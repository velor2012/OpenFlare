'use client';

import { useMemo } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { Cell, Pie, PieChart } from 'recharts';
import { EmptyInline } from '@/components/common';
import { useChartThemePalette } from '@/components/data/chart-theme';
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from '@/components/ui/chart';
import type {
  IPProfileRankItem,
  IPProfileStats,
} from '@/lib/services/openflare';
import { cn } from '@/lib/utils';
import { formatCompactCount } from './profile-scope';

function CompactCount({
  value,
  fmt,
  className,
}: {
  value: number;
  fmt: ReturnType<typeof useFormatter>;
  className?: string;
}) {
  const formatted = formatCompactCount(value, fmt);
  return (
    <span
      className={className}
      title={formatted.abbreviated ? formatted.exact : undefined}
    >
      {formatted.abbreviated ? (
        <>
          <span aria-hidden='true'>{formatted.display}</span>
          <span className='sr-only'>{formatted.exact}</span>
        </>
      ) : (
        formatted.display
      )}
    </span>
  );
}

export function OperatingSystemDonut({
  items,
  compact = false,
}: {
  items: IPProfileRankItem[];
  compact?: boolean;
}) {
  const t = useTranslations('ipProfiles');
  const fmt = useFormatter();
  const palette = useChartThemePalette();

  const { chartData, total } = useMemo(() => {
    const sorted = [...items]
      .filter((item) => item.value && item.requests > 0)
      .sort((a, b) => b.requests - a.requests);
    const sum = sorted.reduce((acc, item) => acc + item.requests, 0);
    return {
      total: sum,
      chartData: sorted.map((item, index) => ({
        id: `os_${index}`,
        label: item.value,
        value: item.requests,
        share: sum > 0 ? item.requests / sum : 0,
        fill:
          item.value === 'Unknown' || item.value === 'Other'
            ? palette.mutedForeground
            : palette.series[index % palette.series.length],
      })),
    };
  }, [items, palette]);

  const chartConfig = useMemo(() => {
    const config: ChartConfig = {};
    for (const entry of chartData) {
      config[entry.id] = { label: entry.label, color: entry.fill };
    }
    return config;
  }, [chartData]);

  if (!chartData.length) {
    return <EmptyInline message={t('osEmpty')} />;
  }

  const sizeClass = compact ? 'size-24' : 'size-28';
  const innerRadius = compact ? 28 : 34;
  const outerRadius = compact ? 42 : 50;
  const initialDimension = compact
    ? { width: 96, height: 96 }
    : { width: 112, height: 112 };
  const totalCount = formatCompactCount(total, fmt);

  return (
    <div
      className={cn(
        'grid items-center gap-3',
        compact
          ? 'grid-cols-[96px_minmax(0,1fr)]'
          : 'grid-cols-1 sm:grid-cols-[112px_minmax(0,1fr)]',
      )}
    >
      <div className={cn('relative mx-auto shrink-0', sizeClass)}>
        <ChartContainer
          config={chartConfig}
          initialDimension={initialDimension}
          className='relative z-10 aspect-auto h-full w-full'
        >
          <PieChart>
            <Pie
              data={chartData}
              dataKey='value'
              nameKey='label'
              cx='50%'
              cy='50%'
              innerRadius={innerRadius}
              outerRadius={outerRadius}
              paddingAngle={chartData.length > 1 ? 2 : 0}
              cornerRadius={2}
              strokeWidth={0}
              isAnimationActive={false}
            >
              {chartData.map((entry) => (
                <Cell key={entry.id} fill={entry.fill} />
              ))}
            </Pie>
            <ChartTooltip
              cursor={false}
              allowEscapeViewBox={{ x: true, y: true }}
              wrapperStyle={{ zIndex: 30, pointerEvents: 'none' }}
              content={
                <ChartTooltipContent
                  hideLabel
                  formatter={(value, name) => {
                    const count = Number(value ?? 0);
                    const share = total > 0 ? count / total : 0;
                    return (
                      <>
                        <span className='text-muted-foreground'>{name}</span>
                        <span className='ml-auto font-mono font-medium tabular-nums text-foreground'>
                          {fmt.number(count)} (
                          {fmt.number(share, {
                            style: 'percent',
                            maximumFractionDigits: 1,
                          })}
                          )
                        </span>
                      </>
                    );
                  }}
                />
              }
            />
          </PieChart>
        </ChartContainer>
        <div className='pointer-events-none absolute inset-0 z-0 flex flex-col items-center justify-center px-2 text-center'>
          <span
            title={totalCount.abbreviated ? totalCount.exact : undefined}
            className={cn(
              'font-semibold tabular-nums tracking-tight text-foreground leading-none',
              compact ? 'text-xs' : 'text-sm',
            )}
          >
            {totalCount.display}
          </span>
          {!compact && (
            <span className='text-[11px] text-muted-foreground mt-0.5'>
              {t('deviceTotal')}
            </span>
          )}
        </div>
      </div>

      <ul className='min-w-0 space-y-1 text-xs'>
        {(compact ? chartData.slice(0, 5) : chartData).map((entry) => (
          <li
            key={entry.id}
            className='flex items-center justify-between gap-2'
          >
            <span className='flex min-w-0 items-center gap-1.5'>
              <span
                className='size-2 shrink-0 rounded-full'
                style={{ backgroundColor: entry.fill }}
              />
              <span className='truncate text-foreground'>{entry.label}</span>
            </span>
            <span className='shrink-0 tabular-nums whitespace-nowrap'>
              {!compact && (
                <CompactCount
                  value={entry.value}
                  fmt={fmt}
                  className='text-muted-foreground mr-1.5'
                />
              )}
              <span className='font-medium text-foreground'>
                {fmt.number(entry.share, {
                  style: 'percent',
                  maximumFractionDigits: compact ? 0 : 1,
                })}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function BrowserBarList({
  items,
  total,
  columns = 1,
}: {
  items: IPProfileRankItem[];
  total: number;
  columns?: 1 | 2;
}) {
  const t = useTranslations('ipProfiles');
  const fmt = useFormatter();
  const palette = useChartThemePalette();

  if (!items.length) {
    return <EmptyInline message={t('browserEmpty')} />;
  }

  const maxRequests = Math.max(1, ...items.map((item) => item.requests));
  const denom = total > 0 ? total : items.reduce((s, r) => s + r.requests, 0);

  return (
    <div
      className={cn(
        'text-xs',
        columns === 2
          ? 'grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2'
          : 'space-y-2',
      )}
    >
      {items.map((item, index) => {
        const color =
          item.value === 'Unknown' || item.value === 'Other'
            ? palette.mutedForeground
            : palette.series[index % palette.series.length];
        const share = denom > 0 ? item.requests / denom : 0;
        return (
          <div key={item.value} className='space-y-1 min-w-0'>
            <div className='flex items-center justify-between gap-2'>
              <span className='truncate font-medium text-foreground'>
                {item.value}
              </span>
              <span className='shrink-0 tabular-nums whitespace-nowrap text-muted-foreground'>
                <CompactCount value={item.requests} fmt={fmt} />
                {' · '}
                <span className='font-medium text-foreground'>
                  {fmt.number(share, {
                    style: 'percent',
                    maximumFractionDigits: 1,
                  })}
                </span>
              </span>
            </div>
            <div className='h-1.5 w-full overflow-hidden rounded-full bg-muted/60'>
              <div
                className='h-full rounded-full'
                style={{
                  width: `${(item.requests / maxRequests) * 100}%`,
                  backgroundColor: color,
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function DeviceSummary({ stats }: { stats: IPProfileStats }) {
  const t = useTranslations('ipProfiles');
  const fmt = useFormatter();
  const topBrowsers = stats.browsers.slice(0, 3);
  const topUas = stats.top_user_agents.slice(0, 3);

  return (
    <div className='space-y-3.5' data-testid='ip-profile-device-analysis'>
      <div className='space-y-2'>
        <div className='text-xs font-medium'>{t('osTitle')}</div>
        <OperatingSystemDonut items={stats.operating_systems} compact />
      </div>

      <div className='space-y-2'>
        <div className='flex items-center justify-between text-xs'>
          <span className='font-medium'>{t('browserTitle')}</span>
          {stats.browsers.length > 0 && (
            <span className='text-muted-foreground'>Top 3</span>
          )}
        </div>
        <BrowserBarList items={topBrowsers} total={stats.requests} />
      </div>

      <div className='space-y-1.5'>
        <div className='flex items-center justify-between text-xs'>
          <span className='font-medium'>{t('uaTitle')}</span>
          {topUas.length > 0 && (
            <span className='text-muted-foreground'>Top 3</span>
          )}
        </div>
        {topUas.length ? (
          <ul className='space-y-1 text-xs'>
            {topUas.map((row) => (
              <li
                key={row.value}
                className='flex items-center justify-between gap-2'
              >
                <span
                  className='truncate font-mono text-foreground'
                  title={row.value}
                >
                  {row.value}
                </span>
                <CompactCount
                  value={row.requests}
                  fmt={fmt}
                  className='shrink-0 tabular-nums text-muted-foreground'
                />
              </li>
            ))}
          </ul>
        ) : (
          <EmptyInline message={t('uaEmpty')} />
        )}
      </div>
    </div>
  );
}
