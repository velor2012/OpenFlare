// Copyright 2026 Arctel.net
// SPDX-License-Identifier: AGPL-3.0-only

package bootstrap

import (
	"context"
	"errors"
	"testing"
	"time"

	admin_inbox "github.com/Rain-kl/OpenFlare/internal/apps/admin/inbox"
	admin_push "github.com/Rain-kl/OpenFlare/internal/apps/admin/push"
	cf "github.com/Rain-kl/OpenFlare/internal/apps/openflare/cloudflare"
	openflaretasks "github.com/Rain-kl/OpenFlare/internal/apps/openflare/tasks"
	"github.com/Rain-kl/OpenFlare/internal/apps/upload"
	cpinbox "github.com/Rain-kl/OpenFlare/internal/controlplane/inbox"
	"github.com/Rain-kl/OpenFlare/internal/listener"
	"github.com/Rain-kl/OpenFlare/internal/model"
	"github.com/Rain-kl/OpenFlare/internal/testhelper/testdb"
	"github.com/Rain-kl/OpenFlare/internal/testhelper/testdb/fixtures"
	"github.com/hibiken/asynq"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestInboxNodeAndTaskPublishers(t *testing.T) {
	RegisterTasks()
	conn := testdb.OpenMigratedSQLite(t)
	ctx := context.Background()

	require.NoError(t, conn.Where("username <> ?", "system").Delete(&fixtures.User{}).Error)
	admin := &fixtures.User{ID: 301, Username: "admin_obs", Nickname: "Admin", Password: "*", IsActive: true, IsAdmin: true}
	require.NoError(t, conn.Create(admin).Error)

	now := time.Date(2027, 1, 2, 11, 0, 0, 0, time.UTC)

	// Pending -> online initial registration must be skipped.
	admin_inbox.HandleNodeConnectionChanged(ctx, listener.NodeStatusChange{
		RecordID: 17, NodeID: "edge-hkg-01", NodeName: "HKG-01", NodeType: "edge_node",
		PreviousStatus: "pending", Status: "online", OccurredAt: now,
	})
	sum, err := cpinbox.GetSummary(ctx, admin.ID)
	require.NoError(t, err)
	assert.Equal(t, int64(0), sum.UnreadCount)

	// Online -> offline emits P1; offline -> online emits P3.
	admin_inbox.HandleNodeConnectionChanged(ctx, listener.NodeStatusChange{
		RecordID: 17, NodeID: "edge-hkg-01", NodeName: "HKG-01", NodeType: "edge_node",
		PreviousStatus: "online", Status: "offline", OccurredAt: now.Add(time.Minute),
	})
	admin_inbox.HandleNodeConnectionChanged(ctx, listener.NodeStatusChange{
		RecordID: 17, NodeID: "edge-hkg-01", NodeName: "HKG-01", NodeType: "edge_node",
		PreviousStatus: "offline", Status: "online", OccurredAt: now.Add(2 * time.Minute),
	})

	// Compute node link must target /nodes/compute/detail?id=... (or /nodes/compute without ID).
	admin_inbox.HandleNodeConnectionChanged(ctx, listener.NodeStatusChange{
		RecordID: 88, NodeID: "compute-tyo-01", NodeName: "TYO-C1", NodeType: "compute_node",
		PreviousStatus: "online", Status: "offline", OccurredAt: now.Add(3 * time.Minute),
	})
	admin_inbox.HandleNodeConnectionChanged(ctx, listener.NodeStatusChange{
		RecordID: 0, NodeID: "compute-tyo-02", NodeName: "TYO-C2", NodeType: "compute_node",
		PreviousStatus: "online", Status: "offline", OccurredAt: now.Add(4 * time.Minute),
	})

	// Health transitions emit P1 and P3.
	admin_inbox.HandleNodeHealthChanged(ctx, listener.NodeStatusChange{
		RecordID: 35, NodeID: "edge-fra-04", NodeName: "FRA-04", NodeType: "edge_node",
		PreviousStatus: "healthy", Status: "unhealthy", OccurredAt: now.Add(5 * time.Minute),
	})
	admin_inbox.HandleNodeHealthChanged(ctx, listener.NodeStatusChange{
		RecordID: 35, NodeID: "edge-fra-04", NodeName: "FRA-04", NodeType: "edge_node",
		PreviousStatus: "unhealthy", Status: "healthy", OccurredAt: now.Add(6 * time.Minute),
	})

	// push:send failure must be ignored to avoid loops.
	admin_inbox.HandleTaskCompleted(ctx, &model.TaskExecution{
		TaskID: "t-push-1", TaskType: admin_push.SendNotificationTask, TaskName: "Send notification",
		Retryable: false, MaxRetry: 0,
	}, nil, errors.New("webhook timeout"))

	// Intermediate retryable failure must be skipped.
	admin_inbox.HandleTaskCompleted(ctx, &model.TaskExecution{
		TaskID: "t-ssl-retry", TaskType: openflaretasks.SSLRenewTask, TaskName: "SSL renew",
		Retryable: true, RetryCount: 1, MaxRetry: 3,
	}, nil, errors.New("temporary dns error"))

	// Ordinary final failure emits P2; critical tasks emit P1.
	admin_inbox.HandleTaskCompleted(ctx, &model.TaskExecution{
		TaskID: "t-ssl-final", TaskType: openflaretasks.SSLRenewTask, TaskName: "SSL renew",
		Retryable: true, RetryCount: 3, MaxRetry: 3,
	}, nil, errors.New("dns verification failed\nsecret stack trace line"))

	admin_inbox.HandleTaskCompleted(ctx, &model.TaskExecution{
		TaskID: "t-db-final", TaskType: openflaretasks.LogDBSwitchTask, TaskName: "Switch log DB",
		Retryable: true, RetryCount: 0, MaxRetry: 3,
	}, nil, asynq.SkipRetry)

	admin_inbox.HandleTaskCompleted(ctx, &model.TaskExecution{
		TaskID: "t-cf-final", TaskType: cf.FailoverCheckTask, TaskName: "Cloudflare failover check",
		Retryable: true, RetryCount: 3, MaxRetry: 3,
	}, nil, errors.New("cloudflare api error"))

	list, err := cpinbox.ListMessages(ctx, admin.ID, cpinbox.ListFilter{Page: 1, PageSize: 20})
	require.NoError(t, err)
	assert.Equal(t, int64(9), list.Total)

	byEvent := make(map[string]cpinbox.MessageItem, len(list.Results))
	for _, item := range list.Results {
		byEvent[item.EventID] = item
	}
	assert.Equal(t, cpinbox.P1, byEvent["task:t-db-final:failed"].Priority)
	assert.Equal(t, cpinbox.P1, byEvent["task:t-cf-final:failed"].Priority)
	assert.Equal(t, cpinbox.P2, byEvent["task:t-ssl-final:failed"].Priority)
	assert.NotContains(t, byEvent["task:t-ssl-final:failed"].Content, "secret stack trace line")
	assert.Equal(t, "/admin/tasks?tab=executions", byEvent["task:t-ssl-final:failed"].Link)

	// Verify compute node detail links.
	var sawComputeDetail, sawComputeList bool
	for _, item := range list.Results {
		if item.Link == "/nodes/compute/detail?id=88" {
			sawComputeDetail = true
		}
		if item.Link == "/nodes/compute" {
			sawComputeList = true
		}
	}
	assert.True(t, sawComputeDetail, "expected /nodes/compute/detail?id=88")
	assert.True(t, sawComputeList, "expected /nodes/compute fallback")
}

func TestSystemCleanupDomainCleanersWired(t *testing.T) {
	RegisterTasks()
	conn := testdb.OpenMigratedSQLite(t)
	ctx := context.Background()

	admin := &fixtures.User{ID: 401, Username: "admin_cleanup", Nickname: "Admin", Password: "*", IsActive: true, IsAdmin: true}
	require.NoError(t, conn.Create(admin).Error)

	now := time.Now().UTC()
	// Expired and recent PushHistory rows.
	require.NoError(t, conn.Create(&model.PushHistory{
		EventKey: "admin_login", Channel: "email", Target: "admin@test.com",
		Title: "Old Login", Content: "Old Content", Level: "INFO", Status: "success",
		CreatedAt: now.AddDate(0, 0, -10),
	}).Error)
	require.NoError(t, conn.Create(&model.PushHistory{
		EventKey: "admin_login", Channel: "lark", Target: "http://webhook.com",
		Title: "New Login", Content: "New Content", Level: "INFO", Status: "success",
		CreatedAt: now,
	}).Error)

	// Expired resolved, recent resolved, and active OpenFlareHealthEvent rows.
	oldResolvedAt := now.AddDate(0, 0, -8)
	recentResolvedAt := now.AddDate(0, 0, -2)
	for _, ev := range []*model.OpenFlareHealthEvent{
		{
			NodeID: "n1", EventType: "expired_resolved", Severity: "warning", Status: "resolved",
			FirstTriggeredAt: oldResolvedAt, LastTriggeredAt: oldResolvedAt, ReportedAt: oldResolvedAt, ResolvedAt: &oldResolvedAt,
		},
		{
			NodeID: "n1", EventType: "recent_resolved", Severity: "warning", Status: "resolved",
			FirstTriggeredAt: recentResolvedAt, LastTriggeredAt: recentResolvedAt, ReportedAt: recentResolvedAt, ResolvedAt: &recentResolvedAt,
		},
		{
			NodeID: "n1", EventType: "old_active", Severity: "critical", Status: "active",
			FirstTriggeredAt: oldResolvedAt, LastTriggeredAt: oldResolvedAt, ReportedAt: oldResolvedAt,
		},
	} {
		require.NoError(t, conn.Create(ev).Error)
	}

	// Expired (>90d) and recent inbox messages.
	resOld, err := cpinbox.Publish(ctx, cpinbox.Message{
		EventID: "old-msg", Source: "node_connection", Priority: cpinbox.P3,
		Title: "Old inbox message", Content: "Should be purged",
	})
	require.NoError(t, err)
	require.NoError(t, conn.Table("w_inbox_messages").Where("id = ?", resOld.MessageID).Update("created_at", now.AddDate(0, 0, -100)).Error)
	_, err = cpinbox.Publish(ctx, cpinbox.Message{
		EventID: "new-msg", Source: "node_connection", Priority: cpinbox.P3,
		Title: "Recent inbox message", Content: "Should be retained",
	})
	require.NoError(t, err)

	_, err = (&upload.SystemCleanupHandler{}).Execute(ctx, nil)
	require.NoError(t, err)

	var pushTitles []string
	require.NoError(t, conn.Model(&model.PushHistory{}).Pluck("title", &pushTitles).Error)
	assert.Equal(t, []string{"New Login"}, pushTitles)

	var healthTypes []string
	require.NoError(t, conn.Model(&model.OpenFlareHealthEvent{}).Order("event_type asc").Pluck("event_type", &healthTypes).Error)
	assert.Equal(t, []string{"old_active", "recent_resolved"}, healthTypes)

	list, err := cpinbox.ListMessages(ctx, admin.ID, cpinbox.ListFilter{Page: 1, PageSize: 20})
	require.NoError(t, err)
	assert.Equal(t, int64(1), list.Total)
	assert.Equal(t, "new-msg", list.Results[0].EventID)
}
