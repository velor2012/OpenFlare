// Copyright 2026 Arctel.net
// SPDX-License-Identifier: AGPL-3.0-only

package node

import (
	"context"
	"errors"
	"strconv"
	"testing"
	"time"

	cpinbox "github.com/Rain-kl/OpenFlare/internal/controlplane/inbox"
	cpnode "github.com/Rain-kl/OpenFlare/internal/controlplane/node"
	"github.com/Rain-kl/OpenFlare/internal/model"
	"github.com/alicebob/miniredis/v2"
	"github.com/redis/go-redis/v9"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestObservabilityAlertEvaluatorStateTransitions(t *testing.T) {
	ctx := context.Background()
	var emitted []cpinbox.Message
	var failPublish bool
	memStore := newMemObsAlertStore()
	evaluator := newObsAlertEvaluator(memStore, func(_ context.Context, msg cpinbox.Message) error {
		if failPublish {
			return errors.New("db unavailable")
		}
		emitted = append(emitted, msg)
		return nil
	})

	nodeA := cpnode.OpenFlareNode{ID: 42, NodeID: "edge-nrt-02", Name: "NRT-02", Status: nodeStatusOnline, NodeType: cpnode.OpenFlareEdgeNodeType}
	online := onlineSetWithSources{
		online:     map[string]struct{}{nodeA.NodeID: {}},
		cpuCoresOK: true,
		accessOK:   true,
	}
	t0 := time.Date(2027, 1, 2, 10, 0, 0, 0, time.UTC)
	thresholds := defaultFleetThresholds()

	// 0. Resource usage at 76% stays silent under the raised 90% default warning threshold.
	belowDefault := map[string]*model.OpenFlareMetricSnapshot{
		nodeA.NodeID: {CPUUsagePercent: 76.0, MemoryUsedBytes: 756, MemoryTotalBytes: 1000},
	}
	require.NoError(t, evaluator.reconcileNodes(ctx, []cpnode.OpenFlareNode{nodeA}, belowDefault, map[string]int{nodeA.NodeID: 4}, nil, online, thresholds, t0.Add(-time.Minute)))
	assert.Empty(t, emitted)

	// 1. CPU warning (P2) and load warning (P2) emitted independently.
	snaps := map[string]*model.OpenFlareMetricSnapshot{
		nodeA.NodeID: {CPUUsagePercent: 91.5, Load5: 4.8},
	}
	require.NoError(t, evaluator.reconcileNodes(ctx, []cpnode.OpenFlareNode{nodeA}, snaps, map[string]int{nodeA.NodeID: 4}, nil, online, thresholds, t0))
	require.Len(t, emitted, 2)
	for _, m := range emitted {
		assert.Equal(t, cpinbox.P2, m.Priority)
		assert.Equal(t, "/nodes/detail?id=42", m.Link)
	}

	// 2. Unchanged severity is suppressed.
	emitted = nil
	require.NoError(t, evaluator.reconcileNodes(ctx, []cpnode.OpenFlareNode{nodeA}, snaps, map[string]int{nodeA.NodeID: 4}, nil, online, thresholds, t0.Add(time.Minute)))
	assert.Empty(t, emitted)

	// 3. Transient cpuCores failure must NOT falsely recover load alert.
	noCores := online
	noCores.cpuCoresOK = false
	require.NoError(t, evaluator.reconcileNodes(ctx, []cpnode.OpenFlareNode{nodeA}, snaps, map[string]int{}, nil, noCores, thresholds, t0.Add(2*time.Minute)))
	assert.Empty(t, emitted)

	// 4. Missing snapshot temporarily must NOT falsely recover cpu or load alerts.
	require.NoError(t, evaluator.reconcileNodes(ctx, []cpnode.OpenFlareNode{nodeA}, map[string]*model.OpenFlareMetricSnapshot{}, map[string]int{nodeA.NodeID: 4}, nil, online, thresholds, t0.Add(3*time.Minute)))
	assert.Empty(t, emitted)

	// 5. Publish failure leaves state uncommitted so next tick retries escalation.
	snaps[nodeA.NodeID] = &model.OpenFlareMetricSnapshot{CPUUsagePercent: 96.2, Load5: 4.8}
	failPublish = true
	require.NoError(t, evaluator.reconcileNodes(ctx, []cpnode.OpenFlareNode{nodeA}, snaps, map[string]int{nodeA.NodeID: 4}, nil, online, thresholds, t0.Add(4*time.Minute)))
	assert.Empty(t, emitted)

	failPublish = false
	require.NoError(t, evaluator.reconcileNodes(ctx, []cpnode.OpenFlareNode{nodeA}, snaps, map[string]int{nodeA.NodeID: 4}, nil, online, thresholds, t0.Add(5*time.Minute)))
	require.Len(t, emitted, 1)
	assert.Equal(t, cpinbox.P1, emitted[0].Priority)
	assert.Contains(t, emitted[0].Content, "96.2%")

	// 6. critical -> warning hysteresis suppresses downgrade alert.
	emitted = nil
	snaps[nodeA.NodeID] = &model.OpenFlareMetricSnapshot{CPUUsagePercent: 91.0, Load5: 4.8}
	require.NoError(t, evaluator.reconcileNodes(ctx, []cpnode.OpenFlareNode{nodeA}, snaps, map[string]int{nodeA.NodeID: 4}, nil, online, thresholds, t0.Add(6*time.Minute)))
	assert.Empty(t, emitted)

	// 7. Memory, storage, and latency alerts fire properly; error_rate recovery wording says "above the SLO threshold".
	snaps[nodeA.NodeID] = &model.OpenFlareMetricSnapshot{
		CPUUsagePercent:   30.0,
		MemoryUsedBytes:   920,
		MemoryTotalBytes:  1000,
		StorageUsedBytes:  960,
		StorageTotalBytes: 1000,
		Load5:             1.2,
	}
	highErrAndLatency := map[string]*fleetAccessAcc{
		nodeA.NodeID: {req: 100, s5xx: 5, rttCount: 50, rttSum: 50 * 300_000},
	}
	require.NoError(t, evaluator.reconcileNodes(ctx, []cpnode.OpenFlareNode{nodeA}, snaps, map[string]int{nodeA.NodeID: 4}, highErrAndLatency, online, thresholds, t0.Add(7*time.Minute)))
	require.Len(t, emitted, 6) // cpu recovered, load recovered, memory warn, storage crit, error_rate crit, latency warn

	// Transient access query failure must NOT falsely recover error_rate or latency.
	emitted = nil
	noAccess := online
	noAccess.accessOK = false
	require.NoError(t, evaluator.reconcileNodes(ctx, []cpnode.OpenFlareNode{nodeA}, snaps, map[string]int{nodeA.NodeID: 4}, nil, noAccess, thresholds, t0.Add(8*time.Minute)))
	assert.Empty(t, emitted)

	// Healthy access recovery emits P3 with accurate "above the SLO threshold" wording.
	healthyAccess := map[string]*fleetAccessAcc{
		nodeA.NodeID: {req: 100, s5xx: 0, rttCount: 50, rttSum: 50 * 20_000},
	}
	require.NoError(t, evaluator.reconcileNodes(ctx, []cpnode.OpenFlareNode{nodeA}, snaps, map[string]int{nodeA.NodeID: 4}, healthyAccess, online, thresholds, t0.Add(9*time.Minute)))
	var sawErrorRateRecovery bool
	for _, m := range emitted {
		if m.Priority == cpinbox.P3 && m.Title == "Request success rate recovered: NRT-02" {
			assert.Contains(t, m.Content, "returned above the SLO threshold")
			sawErrorRateRecovery = true
		}
	}
	assert.True(t, sawErrorRateRecovery)

	// 8. Node going offline prunes active alerts without emitting false P3 recoveries.
	emitted = nil
	offline := onlineSetWithSources{online: map[string]struct{}{}, cpuCoresOK: true, accessOK: true}
	require.NoError(t, evaluator.reconcileNodes(ctx, nil, snaps, map[string]int{}, nil, offline, thresholds, t0.Add(10*time.Minute)))
	assert.Empty(t, emitted)
	remaining, err := memStore.LoadAll(ctx)
	require.NoError(t, err)
	assert.Empty(t, remaining)

	// 9. Custom fractional thresholds govern both triggering and exact alert message wording.
	custom := thresholds
	custom.MemoryWarningPct = 89.5
	custom.MemoryCriticalPct = 92
	custom.SuccessRateSLOPct = 99.95
	custom.SuccessRateCritPct = 99.0
	snaps[nodeA.NodeID] = &model.OpenFlareMetricSnapshot{MemoryUsedBytes: 900, MemoryTotalBytes: 1000}
	sloMissAccess := map[string]*fleetAccessAcc{
		nodeA.NodeID: {req: 2000, s5xx: 2},
	}
	require.NoError(t, evaluator.reconcileNodes(ctx, []cpnode.OpenFlareNode{nodeA}, snaps, map[string]int{nodeA.NodeID: 4}, sloMissAccess, online, custom, t0.Add(11*time.Minute)))
	require.Len(t, emitted, 2)
	var sawMem, sawSLO bool
	for _, m := range emitted {
		assert.Equal(t, cpinbox.P2, m.Priority)
		if m.Title == "Memory usage elevated: NRT-02" {
			assert.Contains(t, m.Content, "89.5% warning threshold")
			sawMem = true
		}
		if m.Title == "Request success rate below SLO: NRT-02" {
			assert.Contains(t, m.Content, "99.95%")
			sawSLO = true
		}
	}
	assert.True(t, sawMem)
	assert.True(t, sawSLO)
}

func TestObservabilityAlertRedisPersistenceAndLeaseExclusion(t *testing.T) {
	mr := miniredis.RunT(t)
	rdb := redis.NewClient(&redis.Options{Addr: mr.Addr()})
	t.Cleanup(func() { _ = rdb.Close() })

	ctx := context.Background()
	store := newRedisObsAlertStore(rdb)
	nodeA := cpnode.OpenFlareNode{ID: 7, NodeID: "edge|sin:01", Name: "SIN-01", Status: nodeStatusOnline, NodeType: cpnode.OpenFlareEdgeNodeType}
	online := onlineSetWithSources{
		online:     map[string]struct{}{nodeA.NodeID: {}},
		cpuCoresOK: true,
		accessOK:   true,
	}
	t0 := time.Date(2027, 1, 2, 12, 0, 0, 0, time.UTC)
	thresholds := defaultFleetThresholds()

	// 1. First evaluator emits CPU warning and commits state to Redis (including node ID containing '|' and ':').
	var emitted1 []cpinbox.Message
	eval1 := newObsAlertEvaluator(store, func(_ context.Context, msg cpinbox.Message) error {
		emitted1 = append(emitted1, msg)
		return nil
	})
	highCPU := map[string]*model.OpenFlareMetricSnapshot{nodeA.NodeID: {CPUUsagePercent: 92.0}}
	require.NoError(t, eval1.reconcileNodes(ctx, []cpnode.OpenFlareNode{nodeA}, highCPU, nil, nil, online, thresholds, t0))
	require.Len(t, emitted1, 1)
	assert.Equal(t, cpinbox.P2, emitted1[0].Priority)

	persisted, err := store.LoadAll(ctx)
	require.NoError(t, err)
	stateKey := obsAlertKey{nodeID: nodeA.NodeID, metric: obsMetricCPU}
	require.Contains(t, persisted, stateKey)
	episodeID := persisted[stateKey].EpisodeID

	// 2. Simulated restart: brand-new evaluator sees active state and emits zero duplicates.
	var emitted2 []cpinbox.Message
	eval2 := newObsAlertEvaluator(newRedisObsAlertStore(rdb), func(_ context.Context, msg cpinbox.Message) error {
		emitted2 = append(emitted2, msg)
		return nil
	})
	require.NoError(t, eval2.reconcileNodes(ctx, []cpnode.OpenFlareNode{nodeA}, highCPU, nil, nil, online, thresholds, t0.Add(time.Minute)))
	assert.Empty(t, emitted2)

	// 3. Recovery on eval2 reuses the persisted episodeID.
	normalCPU := map[string]*model.OpenFlareMetricSnapshot{nodeA.NodeID: {CPUUsagePercent: 25.0}}
	require.NoError(t, eval2.reconcileNodes(ctx, []cpnode.OpenFlareNode{nodeA}, normalCPU, nil, nil, online, thresholds, t0.Add(2*time.Minute)))
	require.Len(t, emitted2, 1)
	assert.Equal(t, cpinbox.P3, emitted2[0].Priority)
	assert.Contains(t, emitted2[0].EventID, "recovered:")
	assert.Equal(t, "obs:edge|sin:01:cpu:recovered:"+strconv.FormatUint(episodeID, 10), emitted2[0].EventID)

	// 4. Multi-replica lease exclusion: only one replica acquires the tick lease in the same window.
	acquired1, err := store.AcquireTickLease(ctx, eval1.owner, obsAlertTickLeaseTTL)
	require.NoError(t, err)
	assert.True(t, acquired1)

	acquired2, err := store.AcquireTickLease(ctx, eval2.owner, obsAlertTickLeaseTTL)
	require.NoError(t, err)
	assert.False(t, acquired2)

	// After lease expiration, the sibling replica can evaluate.
	mr.FastForward(obsAlertTickLeaseTTL + time.Second)
	acquired2, err = store.AcquireTickLease(ctx, eval2.owner, obsAlertTickLeaseTTL)
	require.NoError(t, err)
	assert.True(t, acquired2)
}
