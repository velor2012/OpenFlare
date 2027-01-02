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
	profileDeviceUASampleLimit = 500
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
// sorting. No raw argument can become a dimension or a result label.
func profileDimension(dialect, dimension string) (string, error) {
	if dimension == nodeAccessLogColumnHost {
		return nodeAccessLogColumnHost, nil
	}
	if dimension != nodeAccessLogColumnPath {
		return "", errors.New("unsupported profile dimension")
	}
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
}

// Require an exact address and a time window even for internal callers.
// COUNT OVER preserves cardinality, returning at most limit rows per dimension.
func profileRankQuery(q model.OpenFlareAccessLogQuery, d nodeAccessLogFilterDialect, dimension string, limit int) (string, []any, error) {
	if !q.ExactRemoteAddr || strings.TrimSpace(q.RemoteAddr) == "" || q.Since.IsZero() || !q.Since.Before(q.Until) {
		return "", nil, errors.New("profile ranks require one address and a time window")
	}
	expr, err := profileDimension(d.database, dimension)
	if err != nil {
		return "", nil, err
	}
	where, args := buildNodeAccessLogFilterWithDialect(toNodeAccessLogFilter(q), d)
	sql := fmt.Sprintf(`SELECT observed AS value,COUNT(*) AS hits,COUNT(*) OVER () AS distinct_values
    FROM (SELECT %s AS observed FROM %s WHERE %s) AS matching
    WHERE observed <> '' GROUP BY observed ORDER BY hits DESC, observed LIMIT %d`, expr, (m.NodeAccessLog{}).TableName(), where, normalizeProfileRankLimit(limit))
	return sql, args, nil
}

func profileDeviceTypesQuery(q model.OpenFlareAccessLogQuery, d nodeAccessLogFilterDialect) (string, []any, error) {
	if !q.ExactRemoteAddr || strings.TrimSpace(q.RemoteAddr) == "" || q.Since.IsZero() || !q.Since.Before(q.Until) {
		return "", nil, errors.New("profile device types require one address and a time window")
	}
	where, args := buildNodeAccessLogFilterWithDialect(toNodeAccessLogFilter(q), d)
	sql := fmt.Sprintf(`SELECT user_agent AS value, COUNT(*) AS hits
    FROM %s
    WHERE %s
    GROUP BY user_agent
    ORDER BY hits DESC, user_agent ASC
    LIMIT %d`, (m.NodeAccessLog{}).TableName(), where, profileDeviceUASampleLimit)
	return sql, args, nil
}

type profileRawCount struct {
	Value string
	Hits  int64
}

func aggregateProfileDeviceTypes(rows []profileRawCount) []m.ProfileRank {
	counts := make(map[string]int64, 5)
	for _, r := range rows {
		device := m.ParseDeviceType(strings.TrimSpace(r.Value))
		counts[device] += r.Hits
	}
	distinct := int64(len(counts))
	out := make([]m.ProfileRank, 0, len(counts))
	for device, hits := range counts {
		out = append(out, m.ProfileRank{Value: device, Hits: hits, DistinctValues: distinct})
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].Hits != out[j].Hits {
			return out[i].Hits > out[j].Hits
		}
		return out[i].Value < out[j].Value
	})
	return out
}

func (s *gormLogStore) ProfileRanks(ctx context.Context, q model.OpenFlareAccessLogQuery, dimension string, limit int) ([]m.ProfileRank, error) {
	d := gormNodeAccessLogFilterDialect
	d.database = s.db.Name()
	if isPostgresDialect(s.db) {
		q.Since = ceilLogMicrosecond(q.Since)
		q.Until = ceilLogMicrosecond(q.Until)
	}
	sql, args, err := profileRankQuery(q, d, dimension, limit)
	if err != nil {
		return nil, err
	}
	var out []m.ProfileRank
	err = s.db.WithContext(ctx).Raw(sql, args...).Scan(&out).Error
	return out, err
}

func (s *gormLogStore) ProfileDeviceTypes(ctx context.Context, q model.OpenFlareAccessLogQuery) ([]m.ProfileRank, error) {
	d := gormNodeAccessLogFilterDialect
	d.database = s.db.Name()
	if isPostgresDialect(s.db) {
		q.Since = ceilLogMicrosecond(q.Since)
		q.Until = ceilLogMicrosecond(q.Until)
	}
	sql, args, err := profileDeviceTypesQuery(q, d)
	if err != nil {
		return nil, err
	}
	var rows []profileRawCount
	if err = s.db.WithContext(ctx).Raw(sql, args...).Scan(&rows).Error; err != nil {
		return nil, err
	}
	return aggregateProfileDeviceTypes(rows), nil
}

func (s *clickhouseLogStore) ProfileRanks(ctx context.Context, q model.OpenFlareAccessLogQuery, dimension string, limit int) ([]m.ProfileRank, error) {
	sql, args, err := profileRankQuery(q, chNodeAccessLogFilterDialect, dimension, limit)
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

func (s *clickhouseLogStore) ProfileDeviceTypes(ctx context.Context, q model.OpenFlareAccessLogQuery) ([]m.ProfileRank, error) {
	sql, args, err := profileDeviceTypesQuery(q, chNodeAccessLogFilterDialect)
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
	var raw []profileRawCount
	for rows.Next() {
		var v string
		var hits uint64
		if err = rows.Scan(&v, &hits); err != nil {
			return nil, err
		}
		raw = append(raw, profileRawCount{Value: v, Hits: safeInt64Count(hits)})
	}
	if err = rows.Err(); err != nil {
		return nil, err
	}
	return aggregateProfileDeviceTypes(raw), nil
}
