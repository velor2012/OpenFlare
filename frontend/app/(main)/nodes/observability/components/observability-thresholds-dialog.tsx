'use client';

import { RotateCcw, SlidersHorizontal } from 'lucide-react';
import { useTranslations } from 'next-intl';
import {
  type FormEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { toast } from 'sonner';

import { ErrorInline, LoadingStateWithBorder } from '@/components/common';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  type NodeFleetThresholds,
  NodeService,
} from '@/lib/services/openflare';
import { getErrorMessage } from '@/lib/utils';

import { DEFAULT_FLEET_THRESHOLDS } from './fleet-utils';

type ThresholdFieldKey =
  | 'cpu_warning_pct'
  | 'cpu_critical_pct'
  | 'memory_warning_pct'
  | 'memory_critical_pct'
  | 'storage_warning_pct'
  | 'storage_critical_pct'
  | 'load_warning_per_core'
  | 'load_critical_per_core'
  | 'success_rate_slo_pct'
  | 'success_rate_critical_pct'
  | 'latency_warning_ms';

type FormValues = Record<ThresholdFieldKey, string>;

const MAX_LOAD_PER_CORE = 100;
const MAX_LATENCY_MS = 60_000;

function toFormValues(th: NodeFleetThresholds): FormValues {
  return {
    cpu_warning_pct: String(th.cpu_warning_pct),
    cpu_critical_pct: String(th.cpu_critical_pct),
    memory_warning_pct: String(th.memory_warning_pct),
    memory_critical_pct: String(th.memory_critical_pct),
    storage_warning_pct: String(th.storage_warning_pct),
    storage_critical_pct: String(th.storage_critical_pct),
    load_warning_per_core: String(
      th.load_warning_per_core ??
        DEFAULT_FLEET_THRESHOLDS.load_warning_per_core,
    ),
    load_critical_per_core: String(
      th.load_critical_per_core ??
        DEFAULT_FLEET_THRESHOLDS.load_critical_per_core,
    ),
    success_rate_slo_pct: String(th.success_rate_slo_pct),
    success_rate_critical_pct: String(
      th.success_rate_critical_pct ??
        DEFAULT_FLEET_THRESHOLDS.success_rate_critical_pct,
    ),
    latency_warning_ms: String(th.latency_warning_ms),
  };
}

function parsePositiveNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num <= 0) return null;
  return num;
}

export function ObservabilityThresholdsDialog({
  open,
  initialThresholds,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  initialThresholds: NodeFleetThresholds;
  onOpenChange: (open: boolean) => void;
  onSaved: (thresholds: NodeFleetThresholds) => void;
}) {
  const t = useTranslations('nodeObservability.thresholdsDialog');
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [values, setValues] = useState<FormValues>(() =>
    toFormValues(initialThresholds),
  );
  const requestIdRef = useRef(0);
  const wasOpenRef = useRef(false);
  const initialThresholdsRef = useRef(initialThresholds);
  initialThresholdsRef.current = initialThresholds;

  const fetchThresholds = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setLoading(true);
    setLoadError(null);
    setFormError(null);
    try {
      const latest = await NodeService.getObservabilityThresholds();
      if (requestId !== requestIdRef.current) return;
      setValues(toFormValues(latest));
    } catch (err) {
      if (requestId !== requestIdRef.current) return;
      setLoadError(getErrorMessage(err, t('loadError')));
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, [t]);

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setValues(toFormValues(initialThresholdsRef.current));
      void fetchThresholds();
    } else if (!open && wasOpenRef.current) {
      requestIdRef.current += 1;
      setLoading(false);
      setLoadError(null);
      setFormError(null);
    }
    wasOpenRef.current = open;
  }, [fetchThresholds, open]);

  const handleOpenChange = (nextOpen: boolean) => {
    if (saving && !nextOpen) return;
    onOpenChange(nextOpen);
  };

  const setField = (key: ThresholdFieldKey, value: string) => {
    setFormError(null);
    setValues((prev) => ({ ...prev, [key]: value }));
  };

  const validateAndBuild = (): NodeFleetThresholds | null => {
    const parsed: Record<ThresholdFieldKey, number> = {} as Record<
      ThresholdFieldKey,
      number
    >;
    for (const key of Object.keys(values) as ThresholdFieldKey[]) {
      const num = parsePositiveNumber(values[key]);
      if (num == null) {
        setFormError(t('validation.positiveNumber'));
        return null;
      }
      parsed[key] = num;
    }

    const pctPairs: Array<[ThresholdFieldKey, ThresholdFieldKey]> = [
      ['cpu_warning_pct', 'cpu_critical_pct'],
      ['memory_warning_pct', 'memory_critical_pct'],
      ['storage_warning_pct', 'storage_critical_pct'],
    ];
    for (const [warnKey, critKey] of pctPairs) {
      if (
        parsed[warnKey] > 100 ||
        parsed[critKey] > 100 ||
        parsed[warnKey] >= parsed[critKey]
      ) {
        setFormError(t('validation.resourceOrder'));
        return null;
      }
    }
    if (
      parsed.load_warning_per_core > MAX_LOAD_PER_CORE ||
      parsed.load_critical_per_core > MAX_LOAD_PER_CORE ||
      parsed.load_warning_per_core >= parsed.load_critical_per_core
    ) {
      setFormError(t('validation.loadOrder', { max: MAX_LOAD_PER_CORE }));
      return null;
    }
    if (
      parsed.success_rate_slo_pct > 100 ||
      parsed.success_rate_critical_pct > 100 ||
      parsed.success_rate_critical_pct >= parsed.success_rate_slo_pct
    ) {
      setFormError(t('validation.successRateOrder'));
      return null;
    }
    if (parsed.latency_warning_ms > MAX_LATENCY_MS) {
      setFormError(t('validation.latencyRange', { max: MAX_LATENCY_MS }));
      return null;
    }
    return parsed;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving || loading) return;
    const payload = validateAndBuild();
    if (!payload) return;

    setSaving(true);
    setFormError(null);
    try {
      const updated = await NodeService.updateObservabilityThresholds(payload);
      toast.success(t('saveSuccess'));
      onSaved(updated);
      onOpenChange(false);
    } catch (err) {
      const msg = getErrorMessage(err, t('saveError'));
      setFormError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefaults = () => {
    setFormError(null);
    setValues(toFormValues(DEFAULT_FLEET_THRESHOLDS));
  };

  const resourceRows: Array<{
    key: 'cpu' | 'memory' | 'storage';
    label: string;
    warnKey: ThresholdFieldKey;
    critKey: ThresholdFieldKey;
  }> = [
    {
      key: 'cpu',
      label: t('metrics.cpu'),
      warnKey: 'cpu_warning_pct',
      critKey: 'cpu_critical_pct',
    },
    {
      key: 'memory',
      label: t('metrics.memory'),
      warnKey: 'memory_warning_pct',
      critKey: 'memory_critical_pct',
    },
    {
      key: 'storage',
      label: t('metrics.storage'),
      warnKey: 'storage_warning_pct',
      critKey: 'storage_critical_pct',
    },
  ];

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        data-testid='observability-thresholds-dialog'
        className='sm:max-w-lg'
      >
        <DialogHeader>
          <DialogTitle className='flex items-center gap-2'>
            <SlidersHorizontal
              className='size-4 text-primary'
              aria-hidden='true'
            />
            {t('title')}
          </DialogTitle>
          <DialogDescription>{t('description')}</DialogDescription>
        </DialogHeader>

        {loading ? (
          <LoadingStateWithBorder title={t('loading')} className='py-8' />
        ) : loadError ? (
          <div data-testid='thresholds-load-error' className='py-2'>
            <ErrorInline message={loadError} onRetry={fetchThresholds} />
          </div>
        ) : (
          <form
            noValidate
            onSubmit={handleSubmit}
            className='flex flex-col gap-5'
          >
            <div className='flex flex-col gap-2.5'>
              <div className='text-xs font-medium text-muted-foreground'>
                {t('groups.resources')}
              </div>
              <div className='grid grid-cols-[4.5rem_1fr_1fr] items-center gap-x-3 gap-y-2 rounded-lg border border-dashed p-3'>
                <span className='text-xs text-muted-foreground' />
                <span className='text-xs font-medium text-muted-foreground'>
                  {t('columns.warningPct')}
                </span>
                <span className='text-xs font-medium text-muted-foreground'>
                  {t('columns.criticalPct')}
                </span>

                {resourceRows.map((row) => (
                  <div key={row.key} className='contents'>
                    <Label
                      htmlFor={`threshold-${row.warnKey}`}
                      className='text-xs font-medium'
                    >
                      {row.label}
                    </Label>
                    <Input
                      id={`threshold-${row.warnKey}`}
                      data-testid={`threshold-input-${row.warnKey}`}
                      aria-label={`${row.label} ${t('columns.warningPct')}`}
                      type='number'
                      step='any'
                      disabled={saving}
                      value={values[row.warnKey]}
                      onChange={(e) => setField(row.warnKey, e.target.value)}
                      className='h-8 font-mono tabular-nums'
                    />
                    <Input
                      id={`threshold-${row.critKey}`}
                      data-testid={`threshold-input-${row.critKey}`}
                      aria-label={`${row.label} ${t('columns.criticalPct')}`}
                      type='number'
                      step='any'
                      disabled={saving}
                      value={values[row.critKey]}
                      onChange={(e) => setField(row.critKey, e.target.value)}
                      className='h-8 font-mono tabular-nums'
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className='flex flex-col gap-2.5'>
              <div className='text-xs font-medium text-muted-foreground'>
                {t('groups.load')}
              </div>
              <div className='grid grid-cols-2 gap-3 rounded-lg border border-dashed p-3'>
                <div className='flex flex-col gap-1.5'>
                  <Label
                    htmlFor='threshold-load_warning_per_core'
                    className='text-xs font-medium'
                  >
                    {t('fields.loadWarning')}
                  </Label>
                  <Input
                    id='threshold-load_warning_per_core'
                    data-testid='threshold-input-load_warning_per_core'
                    type='number'
                    step='any'
                    disabled={saving}
                    value={values.load_warning_per_core}
                    onChange={(e) =>
                      setField('load_warning_per_core', e.target.value)
                    }
                    className='h-8 font-mono tabular-nums'
                  />
                </div>
                <div className='flex flex-col gap-1.5'>
                  <Label
                    htmlFor='threshold-load_critical_per_core'
                    className='text-xs font-medium'
                  >
                    {t('fields.loadCritical')}
                  </Label>
                  <Input
                    id='threshold-load_critical_per_core'
                    data-testid='threshold-input-load_critical_per_core'
                    type='number'
                    step='any'
                    disabled={saving}
                    value={values.load_critical_per_core}
                    onChange={(e) =>
                      setField('load_critical_per_core', e.target.value)
                    }
                    className='h-8 font-mono tabular-nums'
                  />
                </div>
              </div>
            </div>

            <div className='flex flex-col gap-2.5'>
              <div className='text-xs font-medium text-muted-foreground'>
                {t('groups.network')}
              </div>
              <div className='grid grid-cols-1 gap-3 rounded-lg border border-dashed p-3 sm:grid-cols-3'>
                <div className='flex flex-col gap-1.5'>
                  <Label
                    htmlFor='threshold-success_rate_slo_pct'
                    className='text-xs font-medium'
                  >
                    {t('fields.successSlo')}
                  </Label>
                  <Input
                    id='threshold-success_rate_slo_pct'
                    data-testid='threshold-input-success_rate_slo_pct'
                    type='number'
                    step='any'
                    disabled={saving}
                    value={values.success_rate_slo_pct}
                    onChange={(e) =>
                      setField('success_rate_slo_pct', e.target.value)
                    }
                    className='h-8 font-mono tabular-nums'
                  />
                </div>
                <div className='flex flex-col gap-1.5'>
                  <Label
                    htmlFor='threshold-success_rate_critical_pct'
                    className='text-xs font-medium'
                  >
                    {t('fields.successCritical')}
                  </Label>
                  <Input
                    id='threshold-success_rate_critical_pct'
                    data-testid='threshold-input-success_rate_critical_pct'
                    type='number'
                    step='any'
                    disabled={saving}
                    value={values.success_rate_critical_pct}
                    onChange={(e) =>
                      setField('success_rate_critical_pct', e.target.value)
                    }
                    className='h-8 font-mono tabular-nums'
                  />
                </div>
                <div className='flex flex-col gap-1.5'>
                  <Label
                    htmlFor='threshold-latency_warning_ms'
                    className='text-xs font-medium'
                  >
                    {t('fields.latencyWarning')}
                  </Label>
                  <Input
                    id='threshold-latency_warning_ms'
                    data-testid='threshold-input-latency_warning_ms'
                    type='number'
                    step='any'
                    disabled={saving}
                    value={values.latency_warning_ms}
                    onChange={(e) =>
                      setField('latency_warning_ms', e.target.value)
                    }
                    className='h-8 font-mono tabular-nums'
                  />
                </div>
              </div>
            </div>

            {formError ? (
              <p
                role='alert'
                data-testid='thresholds-form-error'
                className='text-xs text-destructive'
              >
                {formError}
              </p>
            ) : null}

            <DialogFooter className='flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between'>
              <Button
                type='button'
                variant='dashed'
                size='sm'
                data-testid='thresholds-reset-btn'
                disabled={saving}
                onClick={handleResetDefaults}
              >
                <RotateCcw className='size-3.5' aria-hidden='true' />
                {t('resetDefaults')}
              </Button>
              <div className='flex items-center justify-end gap-2'>
                <Button
                  type='button'
                  variant='outline'
                  size='sm'
                  disabled={saving}
                  onClick={() => onOpenChange(false)}
                >
                  {t('cancel')}
                </Button>
                <Button
                  type='submit'
                  size='sm'
                  data-testid='thresholds-save-btn'
                  disabled={saving}
                >
                  {saving ? t('saving') : t('save')}
                </Button>
              </div>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
