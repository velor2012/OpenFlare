'use client';

import { useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import {
  EmptyInline,
  ErrorInline,
  LoadingStateWithBorder,
} from '@/components/common';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useTableEnd } from '@/hooks/use-table-end';
import {
  AccessLogService,
  type IPProfileRankDimension,
  type IPProfileStats,
} from '@/lib/services/openflare';
import { BrowserBarList, OperatingSystemDonut } from './device-chart';
import { formatCompactCount, type ProfileScope } from './profile-scope';

const PAGE_BATCH_SIZE = 50;

function InfiniteRankPane({
  open,
  scope,
  dimension,
  totalRequests,
  emptyMessage,
  testIdPrefix,
  onTotalChange,
  barColorClass = 'bg-primary/75',
  showShare = true,
}: {
  open: boolean;
  scope: ProfileScope;
  dimension: IPProfileRankDimension;
  totalRequests: number;
  emptyMessage: string;
  testIdPrefix: string;
  onTotalChange?: (total: number) => void;
  barColorClass?: string;
  showShare?: boolean;
}) {
  const t = useTranslations('ipProfiles');
  const td = useTranslations('requestDesk');
  const fmt = useFormatter();

  const filters = {
    remote_addr: scope.row.remote_addr,
    hours: scope.hours,
    until: scope.until,
    waf_action: scope.action,
    dimension,
    limit: PAGE_BATCH_SIZE,
  };

  const query = useInfiniteQuery({
    queryKey: ['openflare', 'access-logs', 'ip-profile-ranks', filters],
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const page = await AccessLogService.ipRanks({
        ...filters,
        offset: pageParam,
      });
      onTotalChange?.(page.total);
      return page;
    },
    getNextPageParam: (last) =>
      last.has_more && last.items.length
        ? last.offset + last.items.length
        : undefined,
    enabled: open,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });

  const rows = query.data?.pages.flatMap((page) => page.items) ?? [];
  const totalDistinct = query.data?.pages[0]?.total ?? 0;
  const maxRequests = Math.max(1, ...rows.map((item) => item.requests));
  const hasMore = Boolean(query.hasNextPage);
  const { scroll, sentinel } = useTableEnd(
    hasMore && !query.isFetchingNextPage && !query.isFetchNextPageError,
    () => void query.fetchNextPage({ cancelRefetch: false }),
  );

  if (query.isPending) {
    return (
      <div className='flex-1 min-h-0'>
        <LoadingStateWithBorder title={td('loading')} />
      </div>
    );
  }

  if (query.error && !rows.length) {
    return (
      <div className='flex-1 min-h-0'>
        <ErrorInline
          message={td('loadFailed')}
          onRetry={() => void query.refetch()}
        />
      </div>
    );
  }

  if (!rows.length) {
    return (
      <div className='flex-1 min-h-0'>
        <EmptyInline message={emptyMessage} />
      </div>
    );
  }

  return (
    <div
      ref={scroll}
      role='region'
      aria-label={dimension}
      tabIndex={0}
      data-testid={`${testIdPrefix}-scroll`}
      className='h-60 lg:h-auto lg:flex-1 lg:min-h-0 overflow-y-auto overscroll-contain hide-scrollbar rounded-lg border divide-y'
    >
      {rows.map((row, index) => {
        const share = totalRequests > 0 ? row.requests / totalRequests : 0;
        return (
          <div
            key={`${row.value}-${index}`}
            className='flex items-start gap-2.5 px-3 py-2 text-xs'
          >
            <span className='w-6 shrink-0 tabular-nums text-muted-foreground'>
              {index + 1}
            </span>
            <div className='min-w-0 flex-1 space-y-1'>
              <div className='font-mono break-all text-foreground'>
                {row.value}
              </div>
              <div className='h-1 w-full overflow-hidden rounded-full bg-muted/60'>
                <div
                  className={`h-full rounded-full ${barColorClass}`}
                  style={{ width: `${(row.requests / maxRequests) * 100}%` }}
                />
              </div>
            </div>
            <span className='shrink-0 text-right tabular-nums whitespace-nowrap'>
              {(() => {
                const count = formatCompactCount(row.requests, fmt);
                return (
                  <span
                    className='font-medium text-foreground'
                    title={count.abbreviated ? count.exact : undefined}
                  >
                    {count.display}
                  </span>
                );
              })()}
              {showShare && (
                <span className='text-muted-foreground'>
                  {' / '}
                  {fmt.number(share, {
                    style: 'percent',
                    maximumFractionDigits: 1,
                  })}
                </span>
              )}
            </span>
          </div>
        );
      })}
      <div
        ref={sentinel}
        className='px-3 py-2.5 text-center text-xs text-muted-foreground'
      >
        {query.isFetchingNextPage ? (
          <span role='status'>{td('loading')}</span>
        ) : query.isFetchNextPageError ? (
          <ErrorInline
            message={td('loadFailed')}
            onRetry={() => void query.fetchNextPage({ cancelRefetch: false })}
          />
        ) : hasMore ? (
          typeof IntersectionObserver === 'undefined' ? (
            <Button
              type='button'
              size='xs'
              variant='outline'
              data-testid={`${testIdPrefix}-load-more`}
              onClick={() => void query.fetchNextPage({ cancelRefetch: false })}
            >
              {td('next')}
            </Button>
          ) : (
            t('scrollForMore')
          )
        ) : (
          t('loadedAll', {
            total: formatCompactCount(totalDistinct, fmt).display,
          })
        )}
      </div>
    </div>
  );
}

export function DistributionDialog({
  open,
  onOpenChange,
  scope,
  stats,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  scope: ProfileScope;
  stats: IPProfileStats;
}) {
  const t = useTranslations('ipProfiles');
  const fmt = useFormatter();
  const [accessTab, setAccessTab] = useState<'path' | 'host'>('path');
  const [uaTotal, setUaTotal] = useState<number>(stats.unique_user_agents);
  const [pathTotal, setPathTotal] = useState<number>(stats.unique_paths);
  const [hostTotal, setHostTotal] = useState<number>(stats.unique_hosts);

  const activeAccessTotal = accessTab === 'path' ? pathTotal : hostTotal;
  const osCount = formatCompactCount(stats.operating_systems.length, fmt);
  const browserCount = formatCompactCount(stats.browsers.length, fmt);
  const uaCount = formatCompactCount(uaTotal, fmt);
  const activeAccessCount = formatCompactCount(activeAccessTotal, fmt);
  const pathCount = formatCompactCount(pathTotal, fmt);
  const hostCount = formatCompactCount(hostTotal, fmt);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className='sm:max-w-5xl md:max-w-6xl p-0 gap-0 overflow-hidden'
        data-testid='ip-profile-distribution-dialog'
      >
        <DialogHeader className='border-b border-dashed px-5 py-4'>
          <DialogTitle>{t('detailTitle')}</DialogTitle>
          <DialogDescription>
            <span className='font-mono tabular-nums text-foreground'>
              {scope.row.remote_addr}
            </span>
          </DialogDescription>
        </DialogHeader>

        <div className='grid gap-0 lg:h-[620px] lg:grid-cols-[minmax(340px,44%)_minmax(0,56%)] lg:divide-x'>
          {/* 左栏：设备信息（OS + 浏览器 + 无限滚动 UA） */}
          <div className='flex min-h-0 min-w-0 flex-col gap-4 border-b border-dashed p-5 lg:h-full lg:border-b-0'>
            <div className='flex shrink-0 items-center justify-between gap-2'>
              <h3 className='text-sm font-semibold'>{t('deviceSection')}</h3>
              <span className='text-xs text-muted-foreground'>
                {t('osTitle')} · {t('browserTitle')} · {t('uaTitle')}
              </span>
            </div>

            <div className='shrink-0 rounded-lg border p-3.5 space-y-2.5'>
              <div className='flex items-center justify-between text-xs'>
                <span className='font-medium'>{t('osTitle')}</span>
                <span
                  className='text-muted-foreground tabular-nums'
                  title={osCount.abbreviated ? osCount.exact : undefined}
                >
                  {t('distinctCount', { n: osCount.display })}
                </span>
              </div>
              <OperatingSystemDonut items={stats.operating_systems} />
            </div>

            <div className='shrink-0 rounded-lg border p-3.5 space-y-2.5'>
              <div className='flex items-center justify-between text-xs'>
                <span className='font-medium'>{t('browserTitle')}</span>
                <span
                  className='text-muted-foreground tabular-nums'
                  title={
                    browserCount.abbreviated ? browserCount.exact : undefined
                  }
                >
                  {t('distinctCount', { n: browserCount.display })}
                </span>
              </div>
              <BrowserBarList
                items={stats.browsers}
                total={stats.requests}
                columns={2}
              />
            </div>

            <div className='flex min-h-0 flex-1 flex-col gap-2'>
              <div className='flex shrink-0 items-center justify-between text-xs'>
                <span className='font-medium'>{t('uaTitle')}</span>
                <span
                  className='text-muted-foreground tabular-nums'
                  title={uaCount.abbreviated ? uaCount.exact : undefined}
                >
                  {t('distinctCount', { n: uaCount.display })}
                </span>
              </div>
              <InfiniteRankPane
                key={`ua-${scope.row.remote_addr}-${scope.until}`}
                open={open}
                scope={scope}
                dimension='user_agent'
                totalRequests={stats.requests}
                emptyMessage={t('uaEmpty')}
                testIdPrefix='ip-profile-ua'
                onTotalChange={setUaTotal}
                barColorClass='bg-primary/60'
                showShare={false}
              />
            </div>
          </div>

          {/* 右栏：访问信息（热门路径 / 热门主机，无限滚动） */}
          <div className='flex min-h-0 min-w-0 flex-col gap-3 p-5 lg:h-full'>
            <div className='flex shrink-0 flex-wrap items-center justify-between gap-2'>
              <h3 className='text-sm font-semibold'>{t('accessSection')}</h3>
              <span
                className='text-xs text-muted-foreground tabular-nums'
                title={
                  activeAccessCount.abbreviated
                    ? activeAccessCount.exact
                    : undefined
                }
              >
                {t('distinctCount', { n: activeAccessCount.display })}
              </span>
            </div>

            <Tabs
              value={accessTab}
              onValueChange={(v) => setAccessTab(v as 'path' | 'host')}
              className='shrink-0'
            >
              <TabsList variant='line' className='w-full justify-start'>
                <TabsTrigger
                  value='path'
                  data-testid='ip-profile-distribution-tab-paths'
                >
                  {t('topPaths')}
                  <span
                    className='ml-1.5 tabular-nums text-muted-foreground'
                    title={pathCount.abbreviated ? pathCount.exact : undefined}
                  >
                    {pathCount.display}
                  </span>
                </TabsTrigger>
                <TabsTrigger
                  value='host'
                  data-testid='ip-profile-distribution-tab-hosts'
                >
                  {t('topHosts')}
                  <span
                    className='ml-1.5 tabular-nums text-muted-foreground'
                    title={hostCount.abbreviated ? hostCount.exact : undefined}
                  >
                    {hostCount.display}
                  </span>
                </TabsTrigger>
              </TabsList>
            </Tabs>

            <div className='flex shrink-0 items-center justify-between px-2 text-xs text-muted-foreground'>
              <span>
                {accessTab === 'path' ? t('pathColumn') : t('hostColumn')}
              </span>
              <span>
                {t('requestsCount')} / {t('share')}
              </span>
            </div>

            <InfiniteRankPane
              key={`${accessTab}-${scope.row.remote_addr}-${scope.until}`}
              open={open}
              scope={scope}
              dimension={accessTab}
              totalRequests={stats.requests}
              emptyMessage={t('emptyRank')}
              testIdPrefix={`ip-profile-${accessTab}`}
              onTotalChange={accessTab === 'path' ? setPathTotal : setHostTotal}
            />
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
