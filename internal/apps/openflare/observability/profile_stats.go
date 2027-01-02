// Copyright 2026 Arctel.net
// SPDX-License-Identifier: AGPL-3.0-only

package observability

import (
	"context"
	"net/http"
	"strconv"
	"strings"
	"time"

	cpobs "github.com/Rain-kl/OpenFlare/internal/controlplane/observability"
	"github.com/Rain-kl/OpenFlare/internal/model"
	m "github.com/Rain-kl/OpenFlare/internal/model/analytics"
	"github.com/Rain-kl/OpenFlare/internal/shared/response"
	"github.com/gin-gonic/gin"
)

const (
	defaultProfileRankPageLimit = 50
	maxProfileRankPageLimit     = 100
)

type profileRank struct {
	Value    string `json:"value"`
	Requests int64  `json:"requests"`
}

type profileStats struct {
	RemoteAddr       string              `json:"remote_addr"`
	Since            time.Time           `json:"since"`
	Until            time.Time           `json:"until"`
	Requests         int64               `json:"requests"`
	ServerErrors     int64               `json:"server_errors"`
	BytesIn          int64               `json:"bytes_in"`
	BytesOut         int64               `json:"bytes_out"`
	UniqueHosts      int64               `json:"unique_hosts"`
	UniquePaths      int64               `json:"unique_paths"`
	UniqueUserAgents int64               `json:"unique_user_agents"`
	TopHosts         []profileRank       `json:"top_hosts"`
	TopPaths         []profileRank       `json:"top_paths"`
	TopUserAgents    []profileRank       `json:"top_user_agents"`
	OperatingSystems []profileRank       `json:"operating_systems"`
	Browsers         []profileRank       `json:"browsers"`
	Trend            []requestTrendPoint `json:"trend"`
	BucketSeconds    int64               `json:"bucket_seconds"`
}

type profileRankPage struct {
	Dimension string        `json:"dimension"`
	Total     int64         `json:"total"`
	Offset    int           `json:"offset"`
	Limit     int           `json:"limit"`
	HasMore   bool          `json:"has_more"`
	Items     []profileRank `json:"items"`
}

func profileRanks(rows []m.ProfileRank) (int64, []profileRank) {
	out := make([]profileRank, 0, len(rows))
	var n int64
	for _, r := range rows {
		n = r.DistinctValues
		out = append(out, profileRank{Value: r.Value, Requests: r.Hits})
	}
	return n, out
}

func readExactProfileQuery(c *gin.Context) (model.OpenFlareAccessLogQuery, bool) {
	q, err := readProfileQuery(c)
	if abortObservabilityError(c, err) {
		return q, false
	}
	// Reuse the validated time/action window. Preserve the raw spelling used
	// for grouping instead of expanding equivalent network representations.
	if q.RemoteAddrRange == nil || strings.Contains(c.Query("remote_addr"), "/") {
		response.AbortWithError(c, http.StatusBadRequest, "one IP address required")
		return q, false
	}
	q.RemoteAddr, q.RemoteAddrRange = c.Query("remote_addr"), nil
	return q, true
}

// IPProfileStatsHandler returns a bounded analysis of the selected address.
// @Summary IP 画像的访问趋势、热门主机/路径与客户端分布
// @Tags openflare-observability
// @Produce json
// @Security SessionCookie
// @Param remote_addr query string true "清单中的单个 IP，精确匹配"
// @Param waf_action query string false "all、observed、blocked，省略时统计全部请求"
// @Param hours query int false "1 至 720 小时，默认 24"
// @Param until query string false "清单返回的截止时间"
// @Success 200 {object} response.Any{data=profileStats}
// @Failure 400 {object} response.Any
// @Failure 403 {object} response.Any
// @Failure 404 {object} response.Any
// @Failure 503 {object} response.Any
// @Router /api/v1/d/access-logs/ip-profiles/stats [get]
func IPProfileStatsHandler(c *gin.Context) {
	c.Header("Cache-Control", "private, no-store")
	if _, ok := requestAdmin(c); !ok {
		return
	}
	q, ok := readExactProfileQuery(c)
	if !ok {
		return
	}
	const timeout = 8 * time.Second
	ctx, cancel := context.WithTimeout(c.Request.Context(), timeout)
	defer cancel()
	report, err := cpobs.IPProfileStats(ctx, q)
	if err != nil {
		response.AbortWithError(c, http.StatusServiceUnavailable, "IP statistics unavailable")
		return
	}
	totals := report.Summary
	out := profileStats{
		RemoteAddr: q.RemoteAddr, Since: q.Since, Until: q.Until, Requests: totals.RequestCount, ServerErrors: totals.ErrorCount,
		BytesIn: totals.RequestLength, BytesOut: totals.BytesSent, Trend: requestTrend(q, report.Timeline), BucketSeconds: report.Timeline.StepSeconds,
	}
	out.UniqueHosts, out.TopHosts = profileRanks(report.Hosts)
	out.UniquePaths, out.TopPaths = profileRanks(report.Paths)
	out.UniqueUserAgents, out.TopUserAgents = profileRanks(report.UserAgents)
	_, out.OperatingSystems = profileRanks(report.OperatingSystems)
	_, out.Browsers = profileRanks(report.Browsers)
	c.JSON(http.StatusOK, response.OK(out))
}

// IPProfileRanksHandler returns paginated path, host or user-agent ranks for one address.
// @Summary 分页查询 IP 画像的热门路径、主机或 User-Agent
// @Tags openflare-observability
// @Produce json
// @Security SessionCookie
// @Param remote_addr query string true "清单中的单个 IP，精确匹配"
// @Param dimension query string true "path、host 或 user_agent"
// @Param waf_action query string false "all、observed、blocked，省略时统计全部请求"
// @Param hours query int false "1 至 720 小时，默认 24"
// @Param until query string false "清单返回的截止时间"
// @Param offset query int false "偏移量，默认 0"
// @Param limit query int false "每批条数，默认 50，最大 100"
// @Success 200 {object} response.Any{data=profileRankPage}
// @Failure 400 {object} response.Any
// @Failure 403 {object} response.Any
// @Failure 404 {object} response.Any
// @Failure 503 {object} response.Any
// @Router /api/v1/d/access-logs/ip-profiles/ranks [get]
func IPProfileRanksHandler(c *gin.Context) {
	c.Header("Cache-Control", "private, no-store")
	if _, ok := requestAdmin(c); !ok {
		return
	}
	q, ok := readExactProfileQuery(c)
	if !ok {
		return
	}
	dimension := c.Query("dimension")
	switch dimension {
	case "path", "host", "user_agent":
	default:
		response.AbortWithError(c, http.StatusBadRequest, "invalid profile rank dimension")
		return
	}
	offset := 0
	if raw, has := c.GetQuery("offset"); has {
		n, err := strconv.Atoi(raw)
		if err != nil || n < 0 || n > 1_000_000 {
			response.AbortWithError(c, http.StatusBadRequest, "invalid profile rank offset")
			return
		}
		offset = n
	}
	limit := defaultProfileRankPageLimit
	if raw, has := c.GetQuery("limit"); has {
		n, err := strconv.Atoi(raw)
		if err != nil || n < 1 || n > maxProfileRankPageLimit {
			response.AbortWithError(c, http.StatusBadRequest, "invalid profile rank limit")
			return
		}
		limit = n
	}
	const timeout = 8 * time.Second
	ctx, cancel := context.WithTimeout(c.Request.Context(), timeout)
	defer cancel()
	rows, err := cpobs.IPProfileRanks(ctx, q, dimension, limit, offset)
	if err != nil {
		response.AbortWithError(c, http.StatusServiceUnavailable, "IP statistics unavailable")
		return
	}
	total, items := profileRanks(rows)
	hasMore := int64(offset+len(items)) < total && len(items) > 0
	c.JSON(http.StatusOK, response.OK(profileRankPage{
		Dimension: dimension,
		Total:     total,
		Offset:    offset,
		Limit:     limit,
		HasMore:   hasMore,
		Items:     items,
	}))
}
