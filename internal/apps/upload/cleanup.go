// Copyright 2026 Arctel.net
// SPDX-License-Identifier: AGPL-3.0-only

package upload

import (
	"context"
	"errors"
	"fmt"
	"maps"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/Rain-kl/OpenFlare/internal/apps/upload/internal/store"

	"gorm.io/gorm"

	"github.com/Rain-kl/OpenFlare/internal/infra/objectstore"
	"github.com/Rain-kl/OpenFlare/internal/infra/task"
	"github.com/Rain-kl/OpenFlare/internal/model"
	"github.com/Rain-kl/OpenFlare/internal/repository/logstore"
	"github.com/Rain-kl/OpenFlare/pkg/logger"
)

const (
	// SystemCleanupTask 系统定期垃圾清理任务标识
	SystemCleanupTask = "system:cleanup"
	// TaskTypeSystemCleanup 系统定期垃圾清理管理类型
	TaskTypeSystemCleanup = "system_cleanup"

	pendingUploadRetentionAge      = time.Hour
	pendingUploadCleanupBatchLimit = 100
)

// DomainCleanupFunc cleans expired records for an external domain and returns a summary fragment.
type DomainCleanupFunc func(ctx context.Context, now time.Time) (summary string, err error)

var (
	retiredPackageCleanersMu sync.RWMutex
	retiredPackageCleaners   = make(map[string]func(ctx context.Context, now time.Time) error)

	domainCleanersMu sync.RWMutex
	domainCleaners   = make(map[string]DomainCleanupFunc)
)

// RegisterDomainCleaner registers or clears a named domain cleanup hook run during system cleanup.
func RegisterDomainCleaner(name string, fn DomainCleanupFunc) {
	domainCleanersMu.Lock()
	defer domainCleanersMu.Unlock()
	if fn == nil {
		delete(domainCleaners, name)
		return
	}
	domainCleaners[name] = fn
}

func runDomainCleaners(ctx context.Context, now time.Time) []string {
	domainCleanersMu.RLock()
	names := slices.Sorted(maps.Keys(domainCleaners))
	cleaners := make([]struct {
		name string
		fn   DomainCleanupFunc
	}, 0, len(names))
	for _, name := range names {
		cleaners = append(cleaners, struct {
			name string
			fn   DomainCleanupFunc
		}{name: name, fn: domainCleaners[name]})
	}
	domainCleanersMu.RUnlock()

	summaries := make([]string, 0, len(cleaners))
	for _, cleaner := range cleaners {
		summary, err := cleaner.fn(ctx, now)
		if err != nil {
			logger.ErrorF(ctx, "System cleanup domain cleaner %q failed: %v", cleaner.name, err)
			continue
		}
		if summary = strings.TrimSpace(summary); summary != "" {
			summaries = append(summaries, summary)
		}
	}
	return summaries
}

// RegisterRetiredPackageCleaner registers or clears a named domain package cleaner run before object deletion.
func RegisterRetiredPackageCleaner(name string, fn func(ctx context.Context, now time.Time) error) {
	retiredPackageCleanersMu.Lock()
	defer retiredPackageCleanersMu.Unlock()
	if fn == nil {
		delete(retiredPackageCleaners, name)
		return
	}
	retiredPackageCleaners[name] = fn
}

func runRetiredPackageCleaners(ctx context.Context, now time.Time) error {
	retiredPackageCleanersMu.RLock()
	names := slices.Sorted(maps.Keys(retiredPackageCleaners))
	cleaners := make([]func(context.Context, time.Time) error, 0, len(names))
	for _, name := range names {
		cleaners = append(cleaners, retiredPackageCleaners[name])
	}
	retiredPackageCleanersMu.RUnlock()

	var errs []error
	for _, cleaner := range cleaners {
		if err := cleaner(ctx, now); err != nil {
			errs = append(errs, err)
		}
	}
	return errors.Join(errs...)
}

// SystemCleanupMeta represents the task metadata.
var SystemCleanupMeta = task.TaskMeta{
	Type:         TaskTypeSystemCleanup,
	AsynqTask:    SystemCleanupTask,
	Name:         "System cleanup",
	Description:  "Periodically remove unused uploads, historical notifications, resolved health events older than 7 days and expired task execution logs",
	SupportsTime: false,
	MaxRetry:     task.DefaultMaxRetry,
	Queue:        task.QueueDefault,
	Retryable:    true,
}

// SystemCleanupHandler 系统定期垃圾清理异步任务处理器
type SystemCleanupHandler struct{}

var _ task.TaskHandler = (*SystemCleanupHandler)(nil)

// Execute 执行系统清理（包含文件清理、历史推送日志和任务执行日志清理）
func (h *SystemCleanupHandler) Execute(ctx context.Context, _ []byte) (*task.TaskResult, error) {
	if readOnly(ctx) {
		return nil, errors.New(errStorageReadOnly)
	}

	totalProcessed, totalDeleted, err := cleanupPendingUploads(ctx)
	if err != nil {
		return nil, err
	}
	now := time.Now().UTC()
	domainSummaries := runDomainCleaners(ctx, now)
	taskLogStats := cleanupLogs(ctx)

	parts := []string{fmt.Sprintf("%d/%d unused uploads", totalDeleted, totalProcessed)}
	parts = append(parts, domainSummaries...)
	parts = append(parts, fmt.Sprintf("%d task execution logs", taskLogStats.HighFrequencyDeleted+taskLogStats.LowFrequencyDeleted))
	msg := fmt.Sprintf("System cleanup completed. Removed %s.", strings.Join(parts, ", "))
	task.AppendLog(ctx, "%s", msg)
	if err := errors.Join(
		runRetiredPackageCleaners(ctx, now),
		cleanupRetiredManagedObjects(ctx),
	); err != nil {
		return nil, err
	}
	return &task.TaskResult{Message: msg}, nil
}

func cleanupRetiredManagedObjects(ctx context.Context) error {
	for {
		items, err := store.ListRetiredManagedUploads(ctx, pendingUploadCleanupBatchLimit)
		if err != nil || len(items) == 0 {
			return err
		}
		_, backend, err := objectstore.Active(ctx)
		if err != nil {
			return err
		}
		for i := range items {
			item := &items[i]
			if err := backend.Delete(ctx, item.FilePath); err != nil {
				return fmt.Errorf("remove retired upload object %d: %w", item.ID, err)
			}
			if err := store.UpdateUpload(ctx, item, map[string]any{"file_path": ""}); err != nil {
				return err
			}
		}
	}
}

func cleanupPendingUploads(ctx context.Context) (totalProcessed, totalDeleted int, err error) {
	var lastID uint64
	cutoff := time.Now().Add(-pendingUploadRetentionAge)

	task.AppendLog(ctx, "Scanning unused uploads, cutoff: %s", cutoff.Format(time.RFC3339))

	for {
		unusedUploads, listErr := store.ListPendingUploadsOlderThan(ctx, lastID, cutoff, pendingUploadCleanupBatchLimit)
		if listErr != nil {
			task.AppendLog(ctx, "Failed to query unused uploads: %v", listErr)
			return totalProcessed, totalDeleted, fmt.Errorf(errQueryUnusedUploadsFailed, listErr)
		}
		if len(unusedUploads) == 0 {
			return totalProcessed, totalDeleted, nil
		}

		task.AppendLog(ctx, "Found %d uploads to clean up in this batch", len(unusedUploads))

		for _, u := range unusedUploads {
			totalProcessed++
			lastID = u.ID

			transitioned := false
			// Multi-step: row lock + ownership-safe soft-delete + stats delta stay orchestrated here.
			if txErr := store.RunInTransaction(ctx, func(tx *gorm.DB) error {
				locked, lockErr := store.GetUploadByIDForUpdateTx(tx, u.ID)
				if lockErr != nil {
					return lockErr
				}
				if locked.Status != model.UploadStatusPending || !locked.CreatedAt.Before(cutoff) {
					return nil
				}
				var removeErr error
				transitioned, removeErr = removeLockedTx(tx, &locked)
				return removeErr
			}); txErr != nil {
				task.AppendLog(ctx, "Failed to clean up upload [ID:%d]: %v", u.ID, txErr)
				continue
			}

			InvalidateUploadMetaCache(ctx, u.ID)
			if transitioned {
				totalDeleted++
			}
		}
	}
}

func cleanupLogs(ctx context.Context) model.TaskExecutionCleanupStats {
	task.AppendLog(ctx, "Cleaning up task execution logs: retaining 3 days for high-frequency tasks and 30 days for low-frequency tasks...")
	taskLogStats, err := task.CleanupTaskExecutionLogs(ctx, time.Now())
	if err != nil {
		task.AppendLog(ctx, "Failed to clean up task execution logs: %v", err)
		logger.ErrorF(ctx, "Failed to clean up task execution logs: %v", err)
	} else {
		task.AppendLog(ctx, "Cleaned up %d task execution logs (%d high-frequency, %d low-frequency)",
			taskLogStats.HighFrequencyDeleted+taskLogStats.LowFrequencyDeleted,
			taskLogStats.HighFrequencyDeleted,
			taskLogStats.LowFrequencyDeleted,
		)
	}

	task.AppendLog(ctx, "Cleaning up expired logs using log database retention and separate short metric retention...")
	summary, err := logstore.CleanupExpired(ctx)
	switch {
	case err != nil:
		logger.ErrorF(ctx, "Failed to clean up expired logs: %v", err)
		task.AppendLog(ctx, "Failed to clean up expired logs: %v", err)
	case summary.Deleted == 0:
		task.AppendLog(ctx, "No expired logs require cleanup (access log retention: %d days; metric retention: %d days)", summary.RetentionDays, summary.MetricRetentionDays)
	default:
		task.AppendLog(ctx, "Log cleanup completed: access log retention %d days, metric retention %d days, deleted %d records", summary.RetentionDays, summary.MetricRetentionDays, summary.Deleted)
	}

	return taskLogStats
}
