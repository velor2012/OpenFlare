// Copyright 2026 Arctel.net
// SPDX-License-Identifier: AGPL-3.0-only

package observability

import (
	"context"
	"fmt"
	"time"

	cpobs "github.com/Rain-kl/OpenFlare/internal/controlplane/observability"
	"github.com/Rain-kl/OpenFlare/internal/infra/task"
	"github.com/Rain-kl/OpenFlare/pkg/logger"
)

const healthEventRetainDays = -7

// CleanupExpiredHealthEvents removes resolved health events older than 7 days and returns a summary fragment.
func CleanupExpiredHealthEvents(ctx context.Context, now time.Time) (string, error) {
	task.AppendLog(ctx, "Cleaning up resolved health events; retaining the last 7 days...")
	cutoff := now.UTC().AddDate(0, 0, healthEventRetainDays)
	deleted, err := cpobs.DeleteResolvedHealthEventsBefore(ctx, cutoff)
	switch {
	case err != nil:
		logger.ErrorF(ctx, "Failed to clean up health events: %v", err)
		task.AppendLog(ctx, "Failed to clean up health events: %v", err)
		return "", err
	case deleted == 0:
		task.AppendLog(ctx, "No expired health events require cleanup (cutoff: %s)", cutoff.Format("2006-01-02 15:04:05"))
	default:
		task.AppendLog(ctx, "Deleted %d resolved health events (cutoff: %s)", deleted, cutoff.Format("2006-01-02 15:04:05"))
	}
	return fmt.Sprintf("%d resolved health events", deleted), nil
}
