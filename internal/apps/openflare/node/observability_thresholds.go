// Copyright 2026 Arctel.net
// SPDX-License-Identifier: AGPL-3.0-only

package node

import (
	"context"
	"encoding/json"
	"errors"
	"math"

	db "github.com/Rain-kl/OpenFlare/internal/infra/persistence"
	"github.com/Rain-kl/OpenFlare/internal/infra/settings"
	"github.com/Rain-kl/OpenFlare/internal/model"
	"github.com/Rain-kl/OpenFlare/pkg/logger"
	"gorm.io/gorm"
)

const (
	maxPercentThreshold          = 100.0
	maxLoadPerCoreThreshold      = 100.0
	maxLatencyWarningMsThreshold = 60000.0
)

func isFiniteInRange(v, minVal, maxVal float64, strictMin bool) bool {
	if math.IsNaN(v) || math.IsInf(v, 0) {
		return false
	}
	if strictMin {
		return v > minVal && v <= maxVal
	}
	return v >= minVal && v <= maxVal
}

func validateFleetThresholds(th FleetThresholds) error {
	pctPairs := [][2]float64{
		{th.CPUWarningPct, th.CPUCriticalPct},
		{th.MemoryWarningPct, th.MemoryCriticalPct},
		{th.StorageWarningPct, th.StorageCriticalPct},
	}
	for _, pair := range pctPairs {
		if !isFiniteInRange(pair[0], 0, maxPercentThreshold, true) ||
			!isFiniteInRange(pair[1], 0, maxPercentThreshold, true) ||
			pair[0] >= pair[1] {
			return newValidationError(errInvalidObservabilityThresholds)
		}
	}
	if !isFiniteInRange(th.LoadWarningPerCore, 0, maxLoadPerCoreThreshold, true) ||
		!isFiniteInRange(th.LoadCriticalPerCore, 0, maxLoadPerCoreThreshold, true) ||
		th.LoadWarningPerCore >= th.LoadCriticalPerCore {
		return newValidationError(errInvalidObservabilityThresholds)
	}
	if !isFiniteInRange(th.SuccessRateCritPct, 0, maxPercentThreshold, true) ||
		!isFiniteInRange(th.SuccessRateSLOPct, 0, maxPercentThreshold, true) ||
		th.SuccessRateCritPct >= th.SuccessRateSLOPct {
		return newValidationError(errInvalidObservabilityThresholds)
	}
	if !isFiniteInRange(th.LatencyWarningMs, 0, maxLatencyWarningMsThreshold, true) {
		return newValidationError(errInvalidObservabilityThresholds)
	}
	return nil
}

func loadFleetThresholdsStrict(ctx context.Context) (FleetThresholds, error) {
	defaults := defaultFleetThresholds()
	if !db.Available(ctx) {
		return defaults, nil
	}
	sc, err := settings.GetSystemConfigByKey(ctx, model.ConfigKeyNodeObservabilityThresholds)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return defaults, nil
		}
		return FleetThresholds{}, err
	}
	if sc.Value == "" {
		return defaults, nil
	}
	decoded := defaults
	if err := json.Unmarshal([]byte(sc.Value), &decoded); err != nil {
		logger.WarnF(ctx, "[NodeObservability] invalid alert thresholds JSON; using defaults: %v", err)
		return defaults, nil
	}
	if err := validateFleetThresholds(decoded); err != nil {
		logger.WarnF(ctx, "[NodeObservability] stored alert thresholds failed validation; using defaults: %v", err)
		return defaults, nil
	}
	return decoded, nil
}

func loadFleetThresholds(ctx context.Context) FleetThresholds {
	th, err := loadFleetThresholdsStrict(ctx)
	if err != nil {
		logger.WarnF(ctx, "[NodeObservability] failed to load alert thresholds; using defaults: %v", err)
		return defaultFleetThresholds()
	}
	return th
}

func clearFleetStreamCache() {
	fleetStreamCache.mu.Lock()
	fleetStreamCache.entries = nil
	fleetStreamCache.mu.Unlock()
}

// GetFleetThresholds returns the active node observability and alert thresholds, surfacing storage errors.
func GetFleetThresholds(ctx context.Context) (FleetThresholds, error) {
	return loadFleetThresholdsStrict(ctx)
}

// UpdateFleetThresholds validates and persists fleet observability and inbox alert thresholds.
func UpdateFleetThresholds(ctx context.Context, input FleetThresholds) (FleetThresholds, error) {
	if err := validateFleetThresholds(input); err != nil {
		return FleetThresholds{}, err
	}
	encoded, err := json.Marshal(input)
	if err != nil {
		return FleetThresholds{}, err
	}
	if err := settings.SaveOrUpdateSystemConfig(
		ctx,
		model.ConfigKeyNodeObservabilityThresholds,
		string(encoded),
	); err != nil {
		return FleetThresholds{}, err
	}
	clearFleetStreamCache()
	return input, nil
}
