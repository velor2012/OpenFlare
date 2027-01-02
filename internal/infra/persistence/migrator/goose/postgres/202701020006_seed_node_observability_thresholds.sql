-- +goose Up
INSERT INTO w_system_configs (key, value, type, visibility, description, created_at, updated_at)
VALUES ('node_observability_thresholds', '{"cpu_warning_pct":90,"cpu_critical_pct":95,"memory_warning_pct":90,"memory_critical_pct":95,"storage_warning_pct":90,"storage_critical_pct":95,"load_warning_per_core":1,"load_critical_per_core":1.5,"success_rate_slo_pct":99.5,"success_rate_critical_pct":99,"latency_warning_ms":250}', 'system', 0, '节点观察与站内信告警阈值配置（JSON）', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT (key) DO NOTHING;

-- +goose Down
DELETE FROM w_system_configs WHERE key = 'node_observability_thresholds';
