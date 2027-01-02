// Copyright 2026 Arctel.net
// SPDX-License-Identifier: AGPL-3.0-only

package logstore

import (
	"context"
	"errors"
	"fmt"
	"sort"
	"strings"

	"github.com/Rain-kl/OpenFlare/internal/model"
	m "github.com/Rain-kl/OpenFlare/internal/model/analytics"
)

const (
	defaultProfileRankLimit    = 5
	maxProfileRankLimit        = 100
	profileClientUASampleLimit = 500
)

func normalizeProfileRankLimit(limit int) int {
	if limit <= 0 {
		return defaultProfileRankLimit
	}
	if limit > maxProfileRankLimit {
		return maxProfileRankLimit
	}
	return limit
}

// Strip legacy query strings and fragments before grouping, not after
// sorting. Only bounded allowlisted dimensions are accepted.
func profileDimension(dialect, dimension string) (string, error) {
	switch dimension {
	case nodeAccessLogColumnHost:
		return nodeAccessLogColumnHost, nil
	case nodeAccessLogColumnUserAgent:
		return "trim(" + nodeAccessLogColumnUserAgent + ")", nil
	case nodeAccessLogColumnPath:
		switch dialect {
		case dbNamePostgres:
			return "split_part(split_part(path, chr(63), 1), '#', 1)", nil
		case dbNameSQLite:
			return "substr(path,1,min(instr(path || char(63),char(63)),instr(path || '#','#'))-1)", nil
		case dbNameClickHouse:
			return "substring(path, 1, least(position(concat(path,char(63)),char(63)),position(concat(path,'#'),'#'))-1)", nil
		default:
			return "", errors.New("unsupported profile database")
		}
	default:
		return "", errors.New("unsupported profile dimension")
	}
}

// Require an exact address and a time window even for internal callers.
// COUNT OVER preserves distinct cardinality across paginated LIMIT/OFFSET reads.
func profileRankQuery(q model.OpenFlareAccessLogQuery, d nodeAccessLogFilterDialect, dimension string, limit, offset int) (string, []any, error) {
	if !q.ExactRemoteAddr || strings.TrimSpace(q.RemoteAddr) == "" || q.Since.IsZero() || !q.Since.Before(q.Until) {
		return "", nil, errors.New("profile ranks require one address and a time window")
	}
	if offset < 0 {
		return "", nil, errors.New("profile rank offset cannot be negative")
	}
	expr, err := profileDimension(d.database, dimension)
	if err != nil {
		return "", nil, err
	}
	where, args := buildNodeAccessLogFilterWithDialect(toNodeAccessLogFilter(q), d)
	sql := fmt.Sprintf(`SELECT observed AS value,COUNT(*) AS hits,COUNT(*) OVER () AS distinct_values
    FROM (SELECT %s AS observed FROM %s WHERE %s) AS matching
    WHERE observed <> '' GROUP BY observed ORDER BY hits DESC, observed LIMIT %d OFFSET %d`, expr, (m.NodeAccessLog{}).TableName(), where, normalizeProfileRankLimit(limit), offset)
	return sql, args, nil
}

func profileClientCountsQuery(q model.OpenFlareAccessLogQuery, d nodeAccessLogFilterDialect) (string, []any, error) {
	if !q.ExactRemoteAddr || strings.TrimSpace(q.RemoteAddr) == "" || q.Since.IsZero() || !q.Since.Before(q.Until) {
		return "", nil, errors.New("profile client breakdown requires one address and a time window")
	}
	where, args := buildNodeAccessLogFilterWithDialect(toNodeAccessLogFilter(q), d)
	sql := fmt.Sprintf(`SELECT user_agent AS value, COUNT(*) AS hits
    FROM %s
    WHERE %s
    GROUP BY user_agent
    ORDER BY hits DESC, user_agent ASC
    LIMIT %d`, (m.NodeAccessLog{}).TableName(), where, profileClientUASampleLimit)
	return sql, args, nil
}

type profileRawCount struct {
	Value string
	Hits  int64
}

func sortedProfileRanks(counts map[string]int64) []m.ProfileRank {
	distinct := int64(len(counts))
	out := make([]m.ProfileRank, 0, len(counts))
	for label, hits := range counts {
		out = append(out, m.ProfileRank{Value: label, Hits: hits, DistinctValues: distinct})
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].Hits != out[j].Hits {
			return out[i].Hits > out[j].Hits
		}
		return out[i].Value < out[j].Value
	})
	return out
}

func aggregateProfileClientBreakdown(rows []profileRawCount) m.ProfileClientBreakdown {
	const (
		initialOSCountCap      = 6
		initialBrowserCountCap = 8
	)
	osCounts := make(map[string]int64, initialOSCountCap)
	browserCounts := make(map[string]int64, initialBrowserCountCap)
	for _, r := range rows {
		ua := strings.TrimSpace(r.Value)
		osCounts[m.ParseOSName(ua)] += r.Hits
		browserCounts[m.ParseBrowserName(ua)] += r.Hits
	}
	return m.ProfileClientBreakdown{
		OperatingSystems: sortedProfileRanks(osCounts),
		Browsers:         sortedProfileRanks(browserCounts),
	}
}

func (s *gormLogStore) ProfileRanks(ctx context.Context, q model.OpenFlareAccessLogQuery, dimension string, limit, offset int) ([]m.ProfileRank, error) {
	d := gormNodeAccessLogFilterDialect
	d.database = s.db.Name()
	if isPostgresDialect(s.db) {
		q.Since = ceilLogMicrosecond(q.Since)
		q.Until = ceilLogMicrosecond(q.Until)
	}
	sql, args, err := profileRankQuery(q, d, dimension, limit, offset)
	if err != nil {
		return nil, err
	}
	var out []m.ProfileRank
	err = s.db.WithContext(ctx).Raw(sql, args...).Scan(&out).Error
	return out, err
}

func (s *gormLogStore) ProfileClientBreakdown(ctx context.Context, q model.OpenFlareAccessLogQuery) (m.ProfileClientBreakdown, error) {
	d := gormNodeAccessLogFilterDialect
	d.database = s.db.Name()
	if isPostgresDialect(s.db) {
		q.Since = ceilLogMicrosecond(q.Since)
		q.Until = ceilLogMicrosecond(q.Until)
	}
	sql, args, err := profileClientCountsQuery(q, d)
	if err != nil {
		return m.ProfileClientBreakdown{}, err
	}
	var rows []profileRawCount
	if err = s.db.WithContext(ctx).Raw(sql, args...).Scan(&rows).Error; err != nil {
		return m.ProfileClientBreakdown{}, err
	}
	return aggregateProfileClientBreakdown(rows), nil
}

func (s *clickhouseLogStore) ProfileRanks(ctx context.Context, q model.OpenFlareAccessLogQuery, dimension string, limit, offset int) ([]m.ProfileRank, error) {
	sql, args, err := profileRankQuery(q, chNodeAccessLogFilterDialect, dimension, limit, offset)
	if err != nil {
		return nil, err
	}
	conn, err := chConn()
	if err != nil {
		return nil, err
	}
	rows, err := conn.Query(ctx, sql, args...)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	var out []m.ProfileRank
	for rows.Next() {
		var v string
		var hits, n uint64
		if err = rows.Scan(&v, &hits, &n); err != nil {
			return nil, err
		}
		out = append(out, m.ProfileRank{Value: v, Hits: safeInt64Count(hits), DistinctValues: safeInt64Count(n)})
	}
	return out, rows.Err()
}

func (s *clickhouseLogStore) ProfileClientBreakdown(ctx context.Context, q model.OpenFlareAccessLogQuery) (m.ProfileClientBreakdown, error) {
	sql, args, err := profileClientCountsQuery(q, chNodeAccessLogFilterDialect)
	if err != nil {
		return m.ProfileClientBreakdown{}, err
	}
	conn, err := chConn()
	if err != nil {
		return m.ProfileClientBreakdown{}, err
	}
	rows, err := conn.Query(ctx, sql, args...)
	if err != nil {
		return m.ProfileClientBreakdown{}, err
	}
	defer func() { _ = rows.Close() }()
	var raw []profileRawCount
	for rows.Next() {
		var v string
		var hits uint64
		if err = rows.Scan(&v, &hits); err != nil {
			return m.ProfileClientBreakdown{}, err
		}
		raw = append(raw, profileRawCount{Value: v, Hits: safeInt64Count(hits)})
	}
	if err = rows.Err(); err != nil {
		return m.ProfileClientBreakdown{}, err
	}
	return aggregateProfileClientBreakdown(raw), nil
}
