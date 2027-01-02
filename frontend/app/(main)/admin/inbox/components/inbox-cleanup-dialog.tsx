// Copyright 2026 Arctel.net
// SPDX-License-Identifier: AGPL-3.0-only

'use client';

import { type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { AlertTriangle, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';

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
import { InboxService } from '@/lib/services/inbox';
import { cn, formatDateTime, getErrorMessage } from '@/lib/utils';

const DEFAULT_DAYS = 30;
const MAX_DAYS = 3650;
const PRESET_DAYS = [0, 7, 30, 90] as const;

function parseDays(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  if (!Number.isInteger(num) || num < 0 || num > MAX_DAYS) return null;
  return num;
}

export function InboxCleanupDialog({
  open,
  onOpenChange,
  onCleaned,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCleaned: (deleted: number, olderThanDays: number) => void;
}) {
  const t = useTranslations('admin.inbox.cleanupDialog');
  const [daysInput, setDaysInput] = useState(String(DEFAULT_DAYS));
  const [error, setError] = useState<string | null>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setDaysInput(String(DEFAULT_DAYS));
      setError(null);
    }
    wasOpenRef.current = open;
  }, [open]);

  const parsedDays = useMemo(() => parseDays(daysInput), [daysInput]);

  const cutoffPreview = useMemo(() => {
    if (parsedDays === null || parsedDays === 0) return null;
    const cutoff = new Date(Date.now() - parsedDays * 86_400_000);
    return formatDateTime(cutoff.toISOString());
  }, [parsedDays]);

  const cleanupMutation = useMutation({
    mutationFn: (days: number) => InboxService.cleanupMessages(days),
    onSuccess: (res, days) => {
      toast.success(t('success', { count: res.deleted }));
      onCleaned(res.deleted, days);
      onOpenChange(false);
    },
    onError: (err: unknown) => {
      const msg = getErrorMessage(err, t('failed'));
      setError(msg);
      toast.error(msg);
    },
  });

  const handleOpenChange = (nextOpen: boolean) => {
    if (cleanupMutation.isPending && !nextOpen) return;
    onOpenChange(nextOpen);
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (cleanupMutation.isPending) return;
    if (parsedDays === null) {
      setError(t('invalidDays', { max: MAX_DAYS }));
      return;
    }
    setError(null);
    cleanupMutation.mutate(parsedDays);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent data-testid='inbox-cleanup-dialog' className='sm:max-w-md'>
        <DialogHeader>
          <DialogTitle className='flex items-center gap-2'>
            <Trash2 className='size-4 text-destructive' aria-hidden='true' />
            {t('title')}
          </DialogTitle>
          <DialogDescription>{t('description')}</DialogDescription>
        </DialogHeader>

        <form
          noValidate
          onSubmit={handleSubmit}
          className='flex flex-col gap-4'
        >
          <div className='flex flex-col gap-2'>
            <Label htmlFor='inbox-cleanup-days' className='text-xs font-medium'>
              {t('daysLabel')}
            </Label>
            <div className='flex items-center gap-2'>
              <Input
                id='inbox-cleanup-days'
                data-testid='inbox-cleanup-days-input'
                type='number'
                step={1}
                disabled={cleanupMutation.isPending}
                value={daysInput}
                onChange={(e) => {
                  setError(null);
                  setDaysInput(e.target.value);
                }}
                aria-invalid={error ? 'true' : undefined}
                className='h-8 font-mono tabular-nums'
              />
              <span className='shrink-0 text-xs text-muted-foreground'>
                {t('daysUnit')}
              </span>
            </div>

            <div className='flex flex-wrap gap-1.5'>
              {PRESET_DAYS.map((preset) => {
                const active = parsedDays === preset;
                return (
                  <button
                    key={preset}
                    type='button'
                    data-testid={`inbox-cleanup-preset-${preset}`}
                    disabled={cleanupMutation.isPending}
                    onClick={() => {
                      setError(null);
                      setDaysInput(String(preset));
                    }}
                    className={cn(
                      'inline-flex h-6.5 items-center rounded-md border border-dashed px-2 text-xs transition-colors',
                      active
                        ? 'border-destructive/50 bg-destructive/10 font-medium text-destructive'
                        : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
                    )}
                  >
                    {preset === 0
                      ? t('presetAll')
                      : t('presetDays', { days: preset })}
                  </button>
                );
              })}
            </div>
          </div>

          {parsedDays !== null ? (
            <div
              data-testid='inbox-cleanup-preview'
              className='flex items-start gap-2 rounded-lg border border-dashed border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive'
            >
              <AlertTriangle
                className='mt-0.5 size-3.5 shrink-0'
                aria-hidden='true'
              />
              <span>
                {parsedDays === 0
                  ? t('previewAll')
                  : t('previewDays', {
                      days: parsedDays,
                      cutoff: cutoffPreview ?? '',
                    })}
              </span>
            </div>
          ) : null}

          {error ? (
            <p
              role='alert'
              data-testid='inbox-cleanup-error'
              className='text-xs text-destructive'
            >
              {error}
            </p>
          ) : null}

          <DialogFooter className='gap-2'>
            <Button
              type='button'
              variant='outline'
              size='sm'
              disabled={cleanupMutation.isPending}
              onClick={() => onOpenChange(false)}
            >
              {t('cancel')}
            </Button>
            <Button
              type='submit'
              variant='destructive'
              size='sm'
              data-testid='inbox-cleanup-confirm-button'
              disabled={cleanupMutation.isPending}
            >
              {cleanupMutation.isPending ? t('deleting') : t('confirm')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
