'use client';

import { type ReactNode, useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { cn } from '@/lib/utils';

export type DisclosureVariant = 'card' | 'plain';

export interface DisclosureSectionProps {
  /** Section heading shown on the toggle row. Defaults to `common.moreOptions`. */
  title?: ReactNode;
  /** Quiet one-line hint aligned to the right on wider viewports. */
  summary?: ReactNode;
  /** Number of non-default options configured inside this section. */
  activeCount?: number;
  /** Optional custom badge replacing the default modified-count badge. */
  badge?: ReactNode;
  /** Marks the section as containing a validation error; auto-expands in uncontrolled mode. */
  hasError?: boolean;
  /** Visual framing: `card` for standalone blocks, `plain` inside an existing card or sheet. */
  variant?: DisclosureVariant;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  disabled?: boolean;
  triggerTestId?: string;
  badgeTestId?: string;
  className?: string;
  contentClassName?: string;
  children: ReactNode;
}

/**
 * Progressive-disclosure collapsible block for Tier 2 (secondary/advanced) options.
 * In uncontrolled mode, transitions of `hasError` from `false` to `true` auto-expand
 * the section so validation feedback is never hidden. In controlled mode, callers own `open`.
 */
export function DisclosureSection({
  title,
  summary,
  activeCount = 0,
  badge,
  hasError = false,
  variant = 'card',
  open: controlledOpen,
  defaultOpen = false,
  onOpenChange,
  disabled = false,
  triggerTestId,
  badgeTestId,
  className,
  contentClassName,
  children,
}: DisclosureSectionProps) {
  const t = useTranslations('common');
  const isControlled = controlledOpen !== undefined;
  const [uncontrolledOpen, setUncontrolledOpen] = useState(
    defaultOpen || hasError,
  );
  const prevHasErrorRef = useRef(hasError);

  useEffect(() => {
    const becameError = hasError && !prevHasErrorRef.current;
    prevHasErrorRef.current = hasError;
    if (!isControlled && becameError) {
      setUncontrolledOpen(true);
    }
  }, [hasError, isControlled]);

  const open = isControlled ? controlledOpen : uncontrolledOpen;
  const handleOpenChange = (next: boolean) => {
    if (!isControlled) {
      setUncontrolledOpen(next);
    }
    onOpenChange?.(next);
  };

  const resolvedTitle = title ?? t('moreOptions');
  const resolvedBadge =
    badge ??
    (hasError ? (
      <Badge variant='destructive' data-testid={badgeTestId}>
        {t('hasValidationError')}
      </Badge>
    ) : activeCount > 0 ? (
      <Badge variant='info' className='tabular-nums' data-testid={badgeTestId}>
        {t('modifiedCount', { count: activeCount })}
      </Badge>
    ) : null);

  return (
    <Collapsible
      open={open}
      onOpenChange={handleOpenChange}
      disabled={disabled}
      className={cn(
        variant === 'card'
          ? 'overflow-hidden rounded-lg border bg-background'
          : 'border-t',
        className,
      )}
    >
      <CollapsibleTrigger asChild>
        <button
          type='button'
          disabled={disabled}
          data-testid={triggerTestId}
          className={cn(
            'flex w-full cursor-pointer items-center justify-between gap-3 text-left transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50',
            variant === 'card'
              ? 'px-3.5 py-3 hover:bg-muted/40 focus-visible:ring-inset'
              : 'py-3 hover:text-foreground',
          )}
        >
          <span className='flex min-w-0 flex-wrap items-center gap-2'>
            <ChevronDown
              aria-hidden='true'
              className={cn(
                'size-4 shrink-0 text-muted-foreground transition-transform duration-150 motion-reduce:transition-none',
                open && 'rotate-180',
              )}
            />
            <span className='text-sm font-medium text-foreground'>
              {resolvedTitle}
            </span>
            {resolvedBadge}
          </span>
          {summary ? (
            <span className='hidden shrink-0 text-xs text-muted-foreground sm:inline'>
              {summary}
            </span>
          ) : null}
        </button>
      </CollapsibleTrigger>
      <CollapsibleContent
        className={cn(
          variant === 'card' ? 'border-t p-4' : 'pb-2 pt-1',
          contentClassName,
        )}
      >
        {children}
      </CollapsibleContent>
    </Collapsible>
  );
}

export interface MoreOptionsToggleProps {
  open: boolean;
  onToggle: () => void;
  /** Optional target element id wired to `aria-controls`. */
  controlsId?: string;
  /** Number of non-default options currently active inside the toggled region. */
  activeCount?: number;
  label?: ReactNode;
  expandedLabel?: ReactNode;
  disabled?: boolean;
  testId?: string;
  className?: string;
}

/**
 * Lightweight inline toggle button for revealing secondary controls in compact
 * forms, toolbars, or filter bars without introducing a card header.
 */
export function MoreOptionsToggle({
  open,
  onToggle,
  controlsId,
  activeCount = 0,
  label,
  expandedLabel,
  disabled = false,
  testId,
  className,
}: MoreOptionsToggleProps) {
  const t = useTranslations('common');
  const displayLabel = open
    ? (expandedLabel ?? label ?? t('lessOptions'))
    : (label ?? t('moreOptions'));

  return (
    <Button
      type='button'
      variant='ghost'
      size='xs'
      disabled={disabled}
      aria-expanded={open}
      aria-controls={controlsId}
      data-testid={testId}
      onClick={onToggle}
      className={cn('text-muted-foreground hover:text-foreground', className)}
    >
      <ChevronDown
        aria-hidden='true'
        className={cn(
          'size-3.5 transition-transform duration-150 motion-reduce:transition-none',
          open && 'rotate-180',
        )}
      />
      <span>{displayLabel}</span>
      {activeCount > 0 ? (
        <Badge variant='info' className='h-4 px-1.5 text-[10px] tabular-nums'>
          {activeCount}
        </Badge>
      ) : null}
    </Button>
  );
}
