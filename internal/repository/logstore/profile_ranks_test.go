// Copyright 2026 Arctel.net
// SPDX-License-Identifier: AGPL-3.0-only

package logstore_test

import (
	"fmt"
	"testing"
	"time"

	"github.com/Rain-kl/OpenFlare/internal/model"
	m "github.com/Rain-kl/OpenFlare/internal/model/analytics"
	"github.com/Rain-kl/OpenFlare/internal/repository/logstore"
	"github.com/Rain-kl/OpenFlare/internal/testhelper/testdb"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func TestIPProfileStats(t *testing.T) {
	testdb.ForEachMigratedDB(t, func(t *testing.T, dialect string, _ *gorm.DB) {
		s, err := logstore.BuildForMigration(t.Context(), dialect)
		require.NoError(t, err)
		exerciseIPProfileStats(t, s.AccessLogs)
	})
}

func exerciseIPProfileStats(t *testing.T, st logstore.AccessLogStore) {
	t.Helper()
	ctx := t.Context()
	at := time.Now().UTC().Truncate(time.Second)
	q := model.OpenFlareAccessLogQuery{Since: at.Add(-time.Hour), Until: at, RemoteAddr: "192.0.2.1", ExactRemoteAddr: true}
	require.NoError(t, st.EnsurePartitions(ctx, q.Since, q.Until))
	var rows []m.NodeAccessLog
	for i, path := range []string{"/one?PRIVATE", "/one#PRIVATE", "/one#PRIVATE?extra", "/two", "/three", "/four", "/five", "/six", "", "/exclude", "/exclude"} {
		rows = append(rows, m.NodeAccessLog{ID: uint64(i + 1), NodeID: "a", RemoteAddr: q.RemoteAddr, LoggedAt: q.Since, Host: fmt.Sprintf("host%d.test", i), Path: path, StatusCode: 200, BytesSent: 11, RequestLength: 12})
	}
	rows[0].StatusCode = 502
	rows[0].UserAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0"
	rows[1].WAFAction = "observed"
	rows[1].UserAgent = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile Safari/605.1.15"
	rows[2].UserAgent = "Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) Safari/605.1.15"
	rows[3].UserAgent = "curl/8.4.0"
	rows[4].UserAgent = "   "
	rows[9].LoggedAt = q.Until
	rows[10].RemoteAddr += "0"
	require.NoError(t, st.BatchInsertNodeAccessLogs(ctx, rows))
	summary, err := st.TrafficSummary(ctx, q)
	require.NoError(t, err)
	require.EqualValues(t, 9, summary.RequestCount)
	require.EqualValues(t, 1, summary.ErrorCount)
	require.EqualValues(t, 99, summary.BytesSent)
	require.EqualValues(t, 108, summary.RequestLength)
	trend, err := st.IPTrend(ctx, q, 60)
	require.NoError(t, err)
	require.Len(t, trend, 1)
	require.EqualValues(t, 9, trend[0].RequestCount)
	paths, err := st.ProfileRanks(ctx, q, "path", 5, 0)
	require.NoError(t, err)
	require.Len(t, paths, 5)
	require.Equal(t, m.ProfileRank{Value: "/one", Hits: 3, DistinctValues: 6}, paths[0])
	secondPagePaths, err := st.ProfileRanks(ctx, q, "path", 5, 5)
	require.NoError(t, err)
	require.Len(t, secondPagePaths, 1)
	require.EqualValues(t, 6, secondPagePaths[0].DistinctValues)
	hosts, err := st.ProfileRanks(ctx, q, "host", 5, 0)
	require.NoError(t, err)
	require.Len(t, hosts, 5)
	require.EqualValues(t, 9, hosts[0].DistinctValues)
	allHosts, err := st.ProfileRanks(ctx, q, "host", 10, 0)
	require.NoError(t, err)
	require.Len(t, allHosts, 9)
	uas, err := st.ProfileRanks(ctx, q, "user_agent", 10, 0)
	require.NoError(t, err)
	require.Len(t, uas, 4)
	require.EqualValues(t, 4, uas[0].DistinctValues)
	clients, err := st.ProfileClientBreakdown(ctx, q)
	require.NoError(t, err)
	require.Equal(t, []m.ProfileRank{
		{Value: "Unknown", Hits: 5, DistinctValues: 4},
		{Value: "iOS", Hits: 2, DistinctValues: 4},
		{Value: "Other", Hits: 1, DistinctValues: 4},
		{Value: "Windows", Hits: 1, DistinctValues: 4},
	}, clients.OperatingSystems)
	require.Equal(t, []m.ProfileRank{
		{Value: "Unknown", Hits: 5, DistinctValues: 4},
		{Value: "Safari", Hits: 2, DistinctValues: 4},
		{Value: "CLI", Hits: 1, DistinctValues: 4},
		{Value: "Chrome", Hits: 1, DistinctValues: 4},
	}, clients.Browsers)
	q.WAFAction = "observed"
	only, err := st.ProfileRanks(ctx, q, "path", 5, 0)
	require.NoError(t, err)
	require.Equal(t, []m.ProfileRank{{Value: "/one", Hits: 1, DistinctValues: 1}}, only)
	onlyClients, err := st.ProfileClientBreakdown(ctx, q)
	require.NoError(t, err)
	require.Equal(t, []m.ProfileRank{{Value: "iOS", Hits: 1, DistinctValues: 1}}, onlyClients.OperatingSystems)
	require.Equal(t, []m.ProfileRank{{Value: "Safari", Hits: 1, DistinctValues: 1}}, onlyClients.Browsers)
	_, err = st.ProfileRanks(ctx, q, "cookie", 5, 0)
	require.Error(t, err)
	_, err = st.ProfileRanks(ctx, q, "path", 5, -1)
	require.Error(t, err)
	q.ExactRemoteAddr = false
	_, err = st.ProfileRanks(ctx, q, "path", 5, 0)
	require.Error(t, err)
	_, err = st.ProfileClientBreakdown(ctx, q)
	require.Error(t, err)
}
