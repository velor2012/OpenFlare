import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';

export interface KeyValueItem {
  label: ReactNode;
  value: ReactNode;
  mono?: boolean;
  fullWidth?: boolean;
}

export interface KeyValueGridProps {
  items: KeyValueItem[];
  columns?: 1 | 2 | 3 | 4;
  /** Render hairline borders on items (defaults to true unless `dashed={false}`). */
  bordered?: boolean;
  /** Legacy alias: `false` disables borders; `true` renders dashed borders. */
  dashed?: boolean;
  compact?: boolean;
  className?: string;
}

const COLUMN_CLASSES: Record<
  NonNullable<KeyValueGridProps['columns']>,
  string
> = {
  1: 'grid-cols-1',
  2: 'grid-cols-1 sm:grid-cols-2',
  3: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3',
  4: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4',
};

/**
 * Responsive metadata key-value grid for detail views and drawers.
 */
export function KeyValueGrid({
  items,
  columns = 2,
  bordered,
  dashed,
  compact = false,
  className,
}: KeyValueGridProps) {
  const showBorder = bordered ?? dashed !== false;
  const useDashed = dashed === true;

  return (
    <dl
      className={cn(
        'grid gap-3',
        COLUMN_CLASSES[columns],
        compact && 'gap-x-4 gap-y-1.5',
        className,
      )}
    >
      {items.map((item, index) => (
        <div
          key={index}
          className={cn(
            'flex flex-col gap-1 rounded-lg px-3 py-2.5',
            showBorder &&
              (useDashed
                ? 'border border-dashed bg-muted/20'
                : 'border bg-muted/20'),
            compact &&
              cn(
                'gap-0 rounded-none border-b px-0 py-1',
                useDashed && 'border-dashed',
              ),
            item.fullWidth && 'sm:col-span-full',
          )}
        >
          <dt className='text-xs text-muted-foreground'>{item.label}</dt>
          <dd
            className={cn(
              'min-w-0 break-words text-xs font-medium text-foreground',
              item.mono && 'font-mono',
            )}
          >
            {item.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
