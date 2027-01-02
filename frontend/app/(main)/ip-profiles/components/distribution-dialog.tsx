'use client';

import { useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import {
  EmptyInline,
  ErrorInline,
  LoadingStateWithBorder,
} from '@/components/common';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  AccessLogService,
  type IPProfileStats,
} from '@/lib/services/openflare';
import type { ProfileScope } from './profile-scope';

const DIALOG_RANK_LIMIT = 100;

type RankRow = { value: string; requests: number };

function ExpandedRankList({
  values,
  totalRequests,
  distinctTotal,
}: {
  values: RankRow[];
  totalRequests: number;
  distinctTotal: number;
}) {
  const t = useTranslations('ipProfiles');
  const fmt = useFormatter();

  if (!values.length) {
    return <EmptyInline message={t('emptyRank')} />;
  }

  const maxRequests = Math.max(1, ...values.map((item) => item.requests));

  return (
    <div className='space-y-3'>
      <div className='flex items-center justify-between text-xs text-muted-foreground px-1'>
        <span>
          {values.length < distinctTotal
            ? t('showingTop', { shown: values.length, total: distinctTotal })
            : t('showingAll', { total: distinctTotal })}
        </span>
        <span>
          {t('requestsCount')} / {t('share')}
        </span>
      </div>
      <div className='max-h-[55vh] overflow-y-auto overscroll-contain rounded-lg border divide-y'>
        {values.map((row, index) => {
          const share = totalRequests > 0 ? row.requests / totalRequests : 0;
          const barWidth = (row.requests / maxRequests) * 100;
          return (
            <div
              key={row.value}
              className='flex items-center gap-3 px-3 py-2 text-xs'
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
                    className='h-full rounded-full bg-primary/70'
                    style={{ width: `${barWidth}%` }}
                  />
                </div>
              </div>
              <div className='shrink-0 text-right tabular-nums whitespace-nowrap'>
                <span className='font-medium text-foreground'>
                  {fmt.number(row.requests)}
                </span>
                <span className='text-muted-foreground'>
                  {' '}
                  /{' '}
                  {fmt.number(share, {
                    style: 'percent',
                    maximumFractionDigits: 1,
                  })}
                </span>
              </div>
            </div>
          );
        })}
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
  const td = useTranslations('requestDesk');
  const fmt = useFormatter();

  const needsMore =
    stats.unique_paths > stats.top_paths.length ||
    stats.unique_hosts > stats.top_hosts.length;

  const filters = {
    remote_addr: scope.row.remote_addr,
    hours: scope.hours,
    until: scope.until,
    waf_action: scope.action,
    limit: DIALOG_RANK_LIMIT,
  };

  const expanded = useQuery({
    queryKey: ['openflare', 'access-logs', 'ip-profile-stats', filters],
    queryFn: () => AccessLogService.ipStats(filters),
    enabled: open && needsMore,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });

  const activeData = needsMore ? expanded.data : stats;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className='sm:max-w-2xl'
        data-testid='ip-profile-distribution-dialog'
      >
        <DialogHeader>
          <DialogTitle>{t('distribution')}</DialogTitle>
          <DialogDescription>
            <span className='font-mono tabular-nums'>
              {scope.row.remote_addr}
            </span>
            {' · '}
            {t('distributionDesc')}
          </DialogDescription>
        </DialogHeader>
        {needsMore && expanded.isPending ? (
          <LoadingStateWithBorder title={td('loading')} />
        ) : needsMore && expanded.error ? (
          <ErrorInline
            message={td('loadFailed')}
            onRetry={() => void expanded.refetch()}
          />
        ) : (
          activeData && (
            <Tabs defaultValue='paths' className='min-w-0'>
              <TabsList variant='line' className='w-full justify-start'>
                <TabsTrigger
                  value='paths'
                  data-testid='ip-profile-distribution-tab-paths'
                >
                  {t('topPaths')}
                  <span className='ml-1.5 tabular-nums text-muted-foreground'>
                    {fmt.number(activeData.unique_paths)}
                  </span>
                </TabsTrigger>
                <TabsTrigger
                  value='hosts'
                  data-testid='ip-profile-distribution-tab-hosts'
                >
                  {t('topHosts')}
                  <span className='ml-1.5 tabular-nums text-muted-foreground'>
                    {fmt.number(activeData.unique_hosts)}
                  </span>
                </TabsTrigger>
              </TabsList>
              <TabsContent value='paths' className='mt-3'>
                <ExpandedRankList
                  values={activeData.top_paths}
                  totalRequests={activeData.requests}
                  distinctTotal={activeData.unique_paths}
                />
              </TabsContent>
              <TabsContent value='hosts' className='mt-3'>
                <ExpandedRankList
                  values={activeData.top_hosts}
                  totalRequests={activeData.requests}
                  distinctTotal={activeData.unique_hosts}
                />
              </TabsContent>
            </Tabs>
          )
        )}
      </DialogContent>
    </Dialog>
  );
}
