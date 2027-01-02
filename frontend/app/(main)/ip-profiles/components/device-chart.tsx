'use client';

import { useMemo } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { Cell, Pie, PieChart } from 'recharts';
import { EmptyInline } from '@/components/common';
import {
  type ChartThemePalette,
  useChartThemePalette,
} from '@/components/data/chart-theme';
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from '@/components/ui/chart';
import type { IPProfileStats } from '@/lib/services/openflare';

const KNOWN_DEVICE_TYPES = new Set([
  'Desktop',
  'Mobile',
  'Tablet',
  'Bot',
  'Unknown',
]);

function deviceColor(key: string, index: number, palette: ChartThemePalette) {
  switch (key) {
    case 'Desktop':
      return palette.series[0];
    case 'Mobile':
      return palette.series[1];
    case 'Tablet':
      return palette.series[2];
    case 'Bot':
      return palette.series[3];
    case 'Unknown':
      return palette.mutedForeground;
    default:
      return palette.series[index % palette.series.length];
  }
}

export function DeviceChart({
  items,
}: {
  items: IPProfileStats['device_types'];
}) {
  const t = useTranslations('ipProfiles');
  const fmt = useFormatter();
  const palette = useChartThemePalette();

  const { chartData, total } = useMemo(() => {
    const valid = items
      .filter((item) => item.value && item.requests > 0)
      .sort((a, b) => b.requests - a.requests);
    const sum = valid.reduce((acc, item) => acc + item.requests, 0);
    return {
      total: sum,
      chartData: valid.map((item, index) => {
        const label = KNOWN_DEVICE_TYPES.has(item.value)
          ? t(`deviceTypes.${item.value}`)
          : item.value;
        return {
          id: item.value,
          label,
          value: item.requests,
          share: sum > 0 ? item.requests / sum : 0,
          fill: deviceColor(item.value, index, palette),
        };
      }),
    };
  }, [items, palette, t]);

  const chartConfig = useMemo(() => {
    const config: ChartConfig = {};
    for (const entry of chartData) {
      config[entry.id] = { label: entry.label, color: entry.fill };
    }
    return config;
  }, [chartData]);

  if (!chartData.length) {
    return <EmptyInline message={t('deviceEmpty')} />;
  }

  return (
    <div className='@container' data-testid='ip-profile-device-analysis'>
      <div className='grid items-center gap-4 @md:grid-cols-[160px_minmax(0,1fr)]'>
        <div className='relative mx-auto h-[160px] w-[160px] shrink-0'>
          <ChartContainer
            config={chartConfig}
            className='aspect-auto h-full w-full'
          >
            <PieChart>
              <Pie
                data={chartData}
                dataKey='value'
                nameKey='label'
                cx='50%'
                cy='50%'
                innerRadius={44}
                outerRadius={68}
                paddingAngle={chartData.length > 1 ? 2 : 0}
                cornerRadius={3}
                strokeWidth={0}
              >
                {chartData.map((entry) => (
                  <Cell key={entry.id} fill={entry.fill} />
                ))}
              </Pie>
              <ChartTooltip
                cursor={false}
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
          <div className='pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-4 text-center'>
            <span className='text-base font-semibold tabular-nums tracking-tight text-foreground'>
              {fmt.number(total)}
            </span>
            <span className='text-[11px] text-muted-foreground'>
              {t('deviceTotal')}
            </span>
          </div>
        </div>

        <ul className='min-w-0 space-y-1.5 text-xs'>
          {chartData.map((entry) => (
            <li
              key={entry.id}
              className='flex items-center justify-between gap-3 py-0.5'
            >
              <div className='flex min-w-0 items-center gap-2'>
                <span
                  className='size-2 shrink-0 rounded-full'
                  style={{ backgroundColor: entry.fill }}
                />
                <span className='truncate text-foreground'>{entry.label}</span>
              </div>
              <div className='flex shrink-0 items-center gap-2 tabular-nums whitespace-nowrap'>
                <span className='text-muted-foreground'>
                  {fmt.number(entry.value)}
                </span>
                <span className='min-w-[3.25rem] text-right font-medium text-foreground'>
                  {fmt.number(entry.share, {
                    style: 'percent',
                    maximumFractionDigits: 1,
                  })}
                </span>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
