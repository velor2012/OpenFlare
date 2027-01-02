// Copyright 2026 Arctel.net
// SPDX-License-Identifier: AGPL-3.0-only

package observability

import (
	"context"
	"errors"
	"net/netip"
	"time"

	"github.com/Rain-kl/OpenFlare/internal/model"
	m "github.com/Rain-kl/OpenFlare/internal/model/analytics"
	"github.com/Rain-kl/OpenFlare/internal/repository/logstore"
)

const (
	profileSummaryRankLimit = 5
	profileSummaryUALimit   = 3
)

// ProfileStats describes one observed address in a fixed request window.
type ProfileStats struct {
	Summary          m.OpenFlareAccessLogTrafficSummary
	Timeline         RequestPage
	Hosts            []m.ProfileRank
	Paths            []m.ProfileRank
	UserAgents       []m.ProfileRank
	OperatingSystems []m.ProfileRank
	Browsers         []m.ProfileRank
}

func validateProfileStatsScope(q model.OpenFlareAccessLogQuery) error {
	a, err := netip.ParseAddr(q.RemoteAddr)
	const maxWindow = 30 * 24 * time.Hour
	if err != nil || a.Zone() != "" || q.Since.IsZero() || !q.Since.Before(q.Until) || q.Until.Sub(q.Since) > maxWindow {
		return errors.New("invalid profile statistics scope")
	}
	return nil
}

// IPProfileStats keeps original address spellings separate, like IPSummaries.
// No prefix match and no open-ended query may broaden an address drill-down.
func IPProfileStats(ctx context.Context, q model.OpenFlareAccessLogQuery) (ProfileStats, error) {
	if err := validateProfileStatsScope(q); err != nil {
		return ProfileStats{}, err
	}
	q.ExactRemoteAddr = true
	st, err := logstore.Active(ctx)
	if err != nil {
		return ProfileStats{}, err
	}
	var result ProfileStats
	result.Summary, err = st.AccessLogs.TrafficSummary(ctx, q)
	if err != nil {
		return ProfileStats{}, err
	}
	result.Timeline.StepSeconds = requestTrendStep(q)
	result.Timeline.Trend, err = st.AccessLogs.IPTrend(ctx, q, result.Timeline.StepSeconds)
	if err != nil {
		return ProfileStats{}, err
	}
	result.Hosts, err = st.AccessLogs.ProfileRanks(ctx, q, "host", profileSummaryRankLimit, 0)
	if err != nil {
		return ProfileStats{}, err
	}
	result.Paths, err = st.AccessLogs.ProfileRanks(ctx, q, "path", profileSummaryRankLimit, 0)
	if err != nil {
		return ProfileStats{}, err
	}
	result.UserAgents, err = st.AccessLogs.ProfileRanks(ctx, q, "user_agent", profileSummaryUALimit, 0)
	if err != nil {
		return ProfileStats{}, err
	}
	clients, err := st.AccessLogs.ProfileClientBreakdown(ctx, q)
	if err != nil {
		return ProfileStats{}, err
	}
	result.OperatingSystems = clients.OperatingSystems
	result.Browsers = clients.Browsers
	return result, nil
}

// IPProfileRanks returns one paginated slice for a single exact address.
func IPProfileRanks(ctx context.Context, q model.OpenFlareAccessLogQuery, dimension string, limit, offset int) ([]m.ProfileRank, error) {
	if err := validateProfileStatsScope(q); err != nil {
		return nil, err
	}
	switch dimension {
	case "path", "host", "user_agent":
	default:
		return nil, errors.New("unsupported profile rank dimension")
	}
	q.ExactRemoteAddr = true
	st, err := logstore.Active(ctx)
	if err != nil {
		return nil, err
	}
	return st.AccessLogs.ProfileRanks(ctx, q, dimension, limit, offset)
}
