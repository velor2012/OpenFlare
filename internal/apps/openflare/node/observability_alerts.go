// Copyright 2026 Arctel.net
// SPDX-License-Identifier: AGPL-3.0-only

package node

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/Rain-kl/OpenFlare/internal/apps/openflare/observability"
	cpinbox "github.com/Rain-kl/OpenFlare/internal/controlplane/inbox"
	cpnode "github.com/Rain-kl/OpenFlare/internal/controlplane/node"
	cpobs "github.com/Rain-kl/OpenFlare/internal/controlplane/observability"
	db "github.com/Rain-kl/OpenFlare/internal/infra/persistence"
	"github.com/Rain-kl/OpenFlare/internal/model"
	"github.com/Rain-kl/OpenFlare/internal/platform/lifecycle"
	"github.com/Rain-kl/OpenFlare/pkg/logger"
	"github.com/redis/go-redis/v9"
)

const (
	inboxSourceNodeObservability = "node_observability"
	obsAlertEvalInterval         = 60 * time.Second
	obsAlertTickLeaseTTL         = 50 * time.Second
	obsAlertActiveRedisKey       = "openflare:obs_alerts:active"
	obsAlertLeaseRedisKey        = "openflare:obs_alerts:tick_lease"
)

type obsAlertKey struct {
	nodeID string
	metric string
}

type obsAlertState struct {
	Severity  string `json:"severity"` // "warning" | "critical"
	EpisodeID uint64 `json:"episode_id"`
}

type obsEvalAvailability struct {
	snapshotOK bool
	cpuCoresOK bool
	accessOK   bool
}

type obsFinding struct {
	metric   string
	severity string
	title    string
	content  string
}

type obsPlannedTransition struct {
	key        obsAlertKey
	isRecovery bool
	nextState  obsAlertState
	msg        cpinbox.Message
}

type onlineSetWithSources struct {
	online     map[string]struct{}
	cpuCoresOK bool
	accessOK   bool
}

type obsAlertStore interface {
	AcquireTickLease(ctx context.Context, owner string, ttl time.Duration) (bool, error)
	LoadAll(ctx context.Context) (map[obsAlertKey]obsAlertState, error)
	Set(ctx context.Context, key obsAlertKey, state obsAlertState) error
	Delete(ctx context.Context, keys ...obsAlertKey) error
}

type memObsAlertStore struct {
	mu     sync.Mutex
	active map[obsAlertKey]obsAlertState
}

func newMemObsAlertStore() *memObsAlertStore {
	return &memObsAlertStore{active: make(map[obsAlertKey]obsAlertState)}
}

func (s *memObsAlertStore) AcquireTickLease(context.Context, string, time.Duration) (bool, error) {
	return true, nil
}

func (s *memObsAlertStore) LoadAll(context.Context) (map[obsAlertKey]obsAlertState, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := make(map[obsAlertKey]obsAlertState, len(s.active))
	for k, v := range s.active {
		out[k] = v
	}
	return out, nil
}

func (s *memObsAlertStore) Set(_ context.Context, key obsAlertKey, state obsAlertState) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.active[key] = state
	return nil
}

func (s *memObsAlertStore) Delete(_ context.Context, keys ...obsAlertKey) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, k := range keys {
		delete(s.active, k)
	}
	return nil
}

type redisObsAlertStore struct {
	client redis.UniversalClient
}

func newRedisObsAlertStore(client redis.UniversalClient) *redisObsAlertStore {
	return &redisObsAlertStore{client: client}
}

func obsAlertField(key obsAlertKey) string {
	return key.nodeID + "|" + key.metric
}

func parseObsAlertField(field string) (obsAlertKey, bool) {
	idx := strings.LastIndex(field, "|")
	if idx <= 0 || idx+1 >= len(field) {
		return obsAlertKey{}, false
	}
	return obsAlertKey{
		nodeID: field[:idx],
		metric: field[idx+1:],
	}, true
}

func (s *redisObsAlertStore) AcquireTickLease(ctx context.Context, owner string, ttl time.Duration) (bool, error) {
	return s.client.SetNX(ctx, db.PrefixedKey(obsAlertLeaseRedisKey), owner, ttl).Result()
}

func (s *redisObsAlertStore) LoadAll(ctx context.Context) (map[obsAlertKey]obsAlertState, error) {
	raw, err := s.client.HGetAll(ctx, db.PrefixedKey(obsAlertActiveRedisKey)).Result()
	if err != nil {
		return nil, err
	}
	out := make(map[obsAlertKey]obsAlertState, len(raw))
	for field, val := range raw {
		key, ok := parseObsAlertField(field)
		if !ok {
			continue
		}
		var state obsAlertState
		if err := json.Unmarshal([]byte(val), &state); err != nil {
			return nil, fmt.Errorf("decode observability alert state %q: %w", field, err)
		}
		out[key] = state
	}
	return out, nil
}

func (s *redisObsAlertStore) Set(ctx context.Context, key obsAlertKey, state obsAlertState) error {
	encoded, err := json.Marshal(state)
	if err != nil {
		return err
	}
	return s.client.HSet(ctx, db.PrefixedKey(obsAlertActiveRedisKey), obsAlertField(key), encoded).Err()
}

func (s *redisObsAlertStore) Delete(ctx context.Context, keys ...obsAlertKey) error {
	if len(keys) == 0 {
		return nil
	}
	fields := make([]string, 0, len(keys))
	for _, k := range keys {
		fields = append(fields, obsAlertField(k))
	}
	return s.client.HDel(ctx, db.PrefixedKey(obsAlertActiveRedisKey), fields...).Err()
}

type obsAlertEvaluator struct {
	owner   string
	store   obsAlertStore
	publish func(context.Context, cpinbox.Message) error
}

func newObsAlertEvaluator(store obsAlertStore, publish func(context.Context, cpinbox.Message) error) *obsAlertEvaluator {
	if store == nil {
		if db.Redis != nil {
			store = newRedisObsAlertStore(db.Redis)
		} else {
			store = newMemObsAlertStore()
		}
	}
	if publish == nil {
		publish = func(ctx context.Context, msg cpinbox.Message) error {
			_, err := cpinbox.Publish(ctx, msg)
			return err
		}
	}
	host, err := os.Hostname()
	if err != nil || host == "" {
		host = "unknown"
	}
	return &obsAlertEvaluator{
		owner:   fmt.Sprintf("%s:%d:%d", host, os.Getpid(), time.Now().UnixNano()),
		store:   store,
		publish: publish,
	}
}

// StartObservabilityAlertMonitor periodically evaluates online edge node health and emits deduplicated inbox alerts.
func StartObservabilityAlertMonitor(ctx context.Context) lifecycle.ShutdownFunc {
	loopCtx, cancel := context.WithCancel(context.WithoutCancel(ctx))
	done := make(chan struct{})
	evaluator := newObsAlertEvaluator(nil, nil)

	go func() {
		defer close(done)
		ticker := time.NewTicker(obsAlertEvalInterval)
		defer ticker.Stop()
		for {
			select {
			case <-loopCtx.Done():
				return
			case <-ticker.C:
				if err := evaluator.evaluateOnce(loopCtx, time.Now().UTC()); err != nil && loopCtx.Err() == nil {
					logger.ErrorF(loopCtx, "[ObservabilityAlerts] evaluation failed: %v", err)
				}
			}
		}
	}()

	return func(shutdownCtx context.Context) error {
		cancel()
		select {
		case <-done:
			return nil
		case <-shutdownCtx.Done():
			return shutdownCtx.Err()
		}
	}
}

func (e *obsAlertEvaluator) evaluateOnce(ctx context.Context, now time.Time) error {
	acquired, err := e.store.AcquireTickLease(ctx, e.owner, obsAlertTickLeaseTTL)
	if err != nil {
		return fmt.Errorf("acquire tick lease: %w", err)
	}
	if !acquired {
		return nil
	}

	nodes, err := cpnode.ListNodes(ctx)
	if err != nil {
		return err
	}

	onlineNodes := make([]cpnode.OpenFlareNode, 0, len(nodes))
	nodeIDs := make([]string, 0, len(nodes))
	nodeIDSet := make(map[string]struct{}, len(nodes))
	for _, n := range nodes {
		if n.NodeType != "" && n.NodeType != cpnode.OpenFlareEdgeNodeType {
			continue
		}
		if computeNodeStatusAt(&n, now) != nodeStatusOnline {
			continue
		}
		onlineNodes = append(onlineNodes, n)
		nodeIDs = append(nodeIDs, n.NodeID)
		nodeIDSet[n.NodeID] = struct{}{}
	}

	if len(onlineNodes) == 0 {
		return e.pruneAbsent(ctx, nodeIDSet)
	}

	latestRows, err := cpobs.ListLatestMetricSnapshotsSince(ctx, "", now.Add(-fleetLatestMetricLookback))
	if err != nil {
		return err
	}
	latestSnapshots := observability.LatestMetricSnapshotsByNode(latestRows)

	cpuCoresOK := true
	cpuCoresByNode, err := cpnode.ListCPUCores(ctx, nodeIDs)
	if err != nil {
		cpuCoresOK = false
		cpuCoresByNode = map[string]int{}
		logger.WarnF(ctx, "[ObservabilityAlerts] failed to load CPU cores; skipping load recovery evaluation: %v", err)
	}

	accessOK := true
	recentAccessRows, err := cpobs.NodePerformanceBuckets(ctx, model.OpenFlareAccessLogQuery{
		Since: now.Add(-fleetHealthLookback),
		Until: now,
	}, int64(fleetHealthLookback.Seconds()))
	if err != nil {
		accessOK = false
		recentAccessRows = nil
		logger.WarnF(ctx, "[ObservabilityAlerts] failed to load access performance buckets; skipping access recovery evaluation: %v", err)
	}
	recentHealthByNode := indexRecentHealthByNode(recentAccessRows, nodeIDSet)

	return e.reconcileNodes(ctx, onlineNodes, latestSnapshots, cpuCoresByNode, recentHealthByNode, onlineSetWithSources{
		online:     nodeIDSet,
		cpuCoresOK: cpuCoresOK,
		accessOK:   accessOK,
	}, loadFleetThresholds(ctx), now)
}

func (e *obsAlertEvaluator) pruneAbsent(ctx context.Context, onlineSet map[string]struct{}) error {
	active, err := e.store.LoadAll(ctx)
	if err != nil {
		return fmt.Errorf("load active alerts: %w", err)
	}
	var absent []obsAlertKey
	for k := range active {
		if _, ok := onlineSet[k.nodeID]; !ok {
			absent = append(absent, k)
		}
	}
	if len(absent) == 0 {
		return nil
	}
	return e.store.Delete(ctx, absent...)
}

func (e *obsAlertEvaluator) reconcileNodes(
	ctx context.Context,
	onlineNodes []cpnode.OpenFlareNode,
	snapshots map[string]*model.OpenFlareMetricSnapshot,
	cpuCores map[string]int,
	healthByNode map[string]*fleetAccessAcc,
	state onlineSetWithSources,
	thresholds FleetThresholds,
	now time.Time,
) error {
	active, err := e.store.LoadAll(ctx)
	if err != nil {
		return fmt.Errorf("load active alerts: %w", err)
	}

	var absent []obsAlertKey
	for k := range active {
		if _, ok := state.online[k.nodeID]; !ok {
			absent = append(absent, k)
			delete(active, k)
		}
	}
	if len(absent) > 0 {
		if err := e.store.Delete(ctx, absent...); err != nil {
			logger.ErrorF(ctx, "[ObservabilityAlerts] failed to prune offline alerts: %v", err)
		}
	}

	for _, n := range onlineNodes {
		snap := snapshots[n.NodeID]
		cores := cpuCores[n.NodeID]
		avail := obsEvalAvailability{
			snapshotOK: snap != nil,
			cpuCoresOK: state.cpuCoresOK && cores > 0,
			accessOK:   state.accessOK,
		}
		findings := evaluateNodeFindings(&n, snap, cores, healthByNode[n.NodeID], thresholds)
		e.applyNodeFindings(ctx, active, &n, findings, avail, now)
	}
	return nil
}

func canConfirmRecovery(metric string, avail obsEvalAvailability) bool {
	switch metric {
	case obsMetricCPU, obsMetricMemory, obsMetricStorage:
		return avail.snapshotOK
	case obsMetricLoad:
		return avail.snapshotOK && avail.cpuCoresOK
	case obsMetricErrorRate, obsMetricLatency:
		return avail.accessOK
	default:
		return avail.snapshotOK
	}
}

func (e *obsAlertEvaluator) applyNodeFindings(
	ctx context.Context,
	active map[obsAlertKey]obsAlertState,
	n *cpnode.OpenFlareNode,
	findings map[string]obsFinding,
	avail obsEvalAvailability,
	now time.Time,
) {
	link, linkText := "/nodes/observability", "View node observability"
	if n.ID > 0 {
		link = fmt.Sprintf("/nodes/detail?id=%d", n.ID)
		linkText = "View node details"
	}
	label := n.Name
	if label == "" {
		label = n.NodeID
	}

	var planned []obsPlannedTransition
	for key, prev := range active {
		if key.nodeID != n.NodeID {
			continue
		}
		if _, stillActive := findings[key.metric]; stillActive {
			continue
		}
		if !canConfirmRecovery(key.metric, avail) {
			continue
		}
		planned = append(planned, obsPlannedTransition{
			key:        key,
			isRecovery: true,
			msg: cpinbox.Message{
				EventID:  fmt.Sprintf("obs:%s:%s:recovered:%d", n.NodeID, key.metric, prev.EpisodeID),
				Source:   inboxSourceNodeObservability,
				Priority: cpinbox.P3,
				Title:    fmt.Sprintf("%s recovered: %s", metricDisplayName(key.metric), label),
				Content:  recoveryContent(key.metric, label),
				Link:     link,
				LinkText: linkText,
			},
		})
	}

	for metric, finding := range findings {
		key := obsAlertKey{nodeID: n.NodeID, metric: metric}
		prev, exists := active[key]
		if exists && (prev.Severity == finding.severity || (prev.Severity == fleetHealthCritical && finding.severity == fleetHealthWarning)) {
			continue
		}
		episodeID := uint64(now.UnixNano())
		if exists && episodeID <= prev.EpisodeID {
			episodeID = prev.EpisodeID + 1
		}
		prio := cpinbox.P2
		if finding.severity == fleetHealthCritical {
			prio = cpinbox.P1
		}
		planned = append(planned, obsPlannedTransition{
			key:        key,
			isRecovery: false,
			nextState:  obsAlertState{Severity: finding.severity, EpisodeID: episodeID},
			msg: cpinbox.Message{
				EventID:  fmt.Sprintf("obs:%s:%s:%s:%d", n.NodeID, metric, finding.severity, episodeID),
				Source:   inboxSourceNodeObservability,
				Priority: prio,
				Title:    finding.title,
				Content:  finding.content,
				Link:     link,
				LinkText: linkText,
			},
		})
	}

	for _, tr := range planned {
		if err := e.publish(context.WithoutCancel(ctx), tr.msg); err != nil {
			logger.ErrorF(ctx, "[ObservabilityAlerts] publish failed for %s/%s (will retry next tick): %v", n.NodeID, tr.msg.EventID, err)
			continue
		}
		if tr.isRecovery {
			delete(active, tr.key)
			if err := e.store.Delete(ctx, tr.key); err != nil {
				logger.ErrorF(ctx, "[ObservabilityAlerts] failed to clear recovered alert state %s/%s: %v", tr.key.nodeID, tr.key.metric, err)
			}
			continue
		}
		active[tr.key] = tr.nextState
		if err := e.store.Set(ctx, tr.key, tr.nextState); err != nil {
			logger.ErrorF(ctx, "[ObservabilityAlerts] failed to persist alert state %s/%s: %v", tr.key.nodeID, tr.key.metric, err)
		}
	}
}

func recoveryContent(metric, label string) string {
	if metric == obsMetricErrorRate {
		return fmt.Sprintf("Request success rate on node %s returned above the SLO threshold.", label)
	}
	return fmt.Sprintf("%s on node %s returned within normal thresholds.", metricDisplayName(metric), label)
}

func evaluateNodeFindings(
	n *cpnode.OpenFlareNode,
	snap *model.OpenFlareMetricSnapshot,
	cpuCores int,
	healthAcc *fleetAccessAcc,
	thresholds FleetThresholds,
) map[string]obsFinding {
	label := n.Name
	if label == "" {
		label = n.NodeID
	}

	var sample nodeMetricSample
	if snap != nil {
		sample.cpuPct = fleetFloatPtr(snap.CPUUsagePercent)
		if snap.MemoryTotalBytes > 0 {
			sample.memPct = fleetFloatPtr(observability.Percentage(snap.MemoryUsedBytes, snap.MemoryTotalBytes))
		}
		if snap.StorageTotalBytes > 0 {
			sample.storagePct = fleetFloatPtr(observability.Percentage(snap.StorageUsedBytes, snap.StorageTotalBytes))
		}
		sample.load5 = snap.Load5
		sample.cpuCores = cpuCores
	}
	if healthAcc != nil {
		sample.reqCount = healthAcc.req
		sample.edgeRTTCount = healthAcc.rttCount
		sample.originRTTCount = healthAcc.originRTTCount
		sample.successRate, sample.edgeRTT, sample.originRTT = computeAccessAverages(healthAcc)
	}

	anomalies := evaluateNodeMetricAnomalies(sample, thresholds)
	findings := make(map[string]obsFinding, len(anomalies))
	for _, a := range anomalies {
		findings[a.metric] = formatObsFinding(label, snap, cpuCores, a, thresholds)
	}
	return findings
}

func formatThresholdValue(v float64) string {
	return strconv.FormatFloat(v, 'f', -1, 64)
}

func formatObsFinding(label string, snap *model.OpenFlareMetricSnapshot, cpuCores int, a nodeMetricAnomaly, thresholds FleetThresholds) obsFinding {
	switch a.metric {
	case obsMetricCPU, obsMetricMemory, obsMetricStorage:
		name := metricDisplayName(a.metric)
		warnAt, critAt := resourceThresholdsForMetric(a.metric, thresholds)
		if a.severity == fleetHealthCritical {
			return obsFinding{
				metric:   a.metric,
				severity: a.severity,
				title:    fmt.Sprintf("%s critical: %s", name, label),
				content:  fmt.Sprintf("%s on node %s reached %.1f%%, exceeding the %s%% critical threshold.\n\nInspect request volume and process resource usage on this node.", name, label, a.value, formatThresholdValue(critAt)),
			}
		}
		return obsFinding{
			metric:   a.metric,
			severity: a.severity,
			title:    fmt.Sprintf("%s elevated: %s", name, label),
			content:  fmt.Sprintf("%s on node %s reached %.1f%%, exceeding the %s%% warning threshold.", name, label, a.value, formatThresholdValue(warnAt)),
		}
	case obsMetricLoad:
		var load5 float64
		if snap != nil {
			load5 = snap.Load5
		}
		if a.severity == fleetHealthCritical {
			return obsFinding{
				metric:   a.metric,
				severity: a.severity,
				title:    fmt.Sprintf("System load critical: %s", label),
				content:  fmt.Sprintf("The 5-minute load average on node %s reached %.2f (%d logical cores, %.2f per core), exceeding the critical threshold of %s.\n\nCheck CPU contention and blocked processes on this node.", label, load5, cpuCores, a.value, formatThresholdValue(thresholds.LoadCriticalPerCore)),
			}
		}
		return obsFinding{
			metric:   a.metric,
			severity: a.severity,
			title:    fmt.Sprintf("System load elevated: %s", label),
			content:  fmt.Sprintf("The 5-minute load average on node %s reached %.2f (%d logical cores, %.2f per core), exceeding the warning threshold of %s.\n\nMonitor concurrent workload on this node.", label, load5, cpuCores, a.value, formatThresholdValue(thresholds.LoadWarningPerCore)),
		}
	case obsMetricErrorRate:
		if a.severity == fleetHealthCritical {
			return obsFinding{
				metric:   a.metric,
				severity: a.severity,
				title:    fmt.Sprintf("Request success rate critical: %s", label),
				content:  fmt.Sprintf("Non-5xx success rate on node %s over the last hour dropped to %.2f%% (%d requests), below the critical threshold of %s%%.\n\nInspect upstream health and edge error logs.", label, a.value, a.sampleCount, formatThresholdValue(thresholds.SuccessRateCritPct)),
			}
		}
		return obsFinding{
			metric:   a.metric,
			severity: a.severity,
			title:    fmt.Sprintf("Request success rate below SLO: %s", label),
			content:  fmt.Sprintf("Non-5xx success rate on node %s over the last hour is %.2f%% (%d requests), below the target SLO of %s%%.", label, a.value, a.sampleCount, formatThresholdValue(thresholds.SuccessRateSLOPct)),
		}
	case obsMetricLatency:
		if a.isOrigin {
			return obsFinding{
				metric:   a.metric,
				severity: a.severity,
				title:    fmt.Sprintf("Origin latency elevated: %s", label),
				content:  fmt.Sprintf("Average origin TCP RTT on node %s over the last hour is %.0f ms (%d samples), exceeding the warning threshold of %s ms.", label, a.value, a.sampleCount, formatThresholdValue(thresholds.LatencyWarningMs)),
			}
		}
		return obsFinding{
			metric:   a.metric,
			severity: a.severity,
			title:    fmt.Sprintf("Edge network latency elevated: %s", label),
			content:  fmt.Sprintf("Average client-to-edge TCP RTT on node %s over the last hour is %.0f ms (%d samples), exceeding the warning threshold of %s ms.", label, a.value, a.sampleCount, formatThresholdValue(thresholds.LatencyWarningMs)),
		}
	default:
		return obsFinding{metric: a.metric, severity: a.severity}
	}
}

func resourceThresholdsForMetric(metric string, thresholds FleetThresholds) (float64, float64) {
	switch metric {
	case obsMetricCPU:
		return thresholds.CPUWarningPct, thresholds.CPUCriticalPct
	case obsMetricMemory:
		return thresholds.MemoryWarningPct, thresholds.MemoryCriticalPct
	case obsMetricStorage:
		return thresholds.StorageWarningPct, thresholds.StorageCriticalPct
	default:
		return fleetResourceWarningPct, fleetResourceCriticalPct
	}
}

func metricDisplayName(metric string) string {
	switch metric {
	case obsMetricCPU:
		return "CPU usage"
	case obsMetricMemory:
		return "Memory usage"
	case obsMetricStorage:
		return "Storage usage"
	case obsMetricLoad:
		return "System load"
	case obsMetricErrorRate:
		return "Request success rate"
	case obsMetricLatency:
		return "Network latency"
	default:
		return metric
	}
}
