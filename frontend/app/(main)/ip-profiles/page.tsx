'use client';

import { useState, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { RequireAdminAuth } from '@/components/auth/require-auth';
import Link from 'next/link';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import {
  AlertCircle,
  ArrowUpRight,
  Copy,
  Download,
  Fingerprint,
  Plus,
  RefreshCw,
  ShieldPlus,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  PageContainer,
  PageHeader,
  SearchInput,
  ErrorInline,
  LoadingStateWithBorder,
  EmptyInline,
  IPGroupQuickAddBody,
} from '@/components/common';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectGroup,
  SelectItem,
} from '@/components/ui/select';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Sheet,
  SheetHeader,
  SheetTitle,
  SheetContent,
} from '@/components/ui/sheet';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { useIsMobile } from '@/hooks/use-mobile';
import {
  AccessLogService,
  type IPProfileFilters,
} from '@/lib/services/openflare';
import { copyTextToClipboard } from '@/lib/utils';
import { ProfileList } from './components/profile-list';
import { ProfileScore } from './components/profile-score';
import { RiskTab } from './components/risk-tab';
import { TrafficTab } from './components/traffic-tab';
import { addressBits } from '@/lib/utils/ip-profile';
import {
  formatCompactCount,
  validProfileSearch,
  exportProfilePage,
  requestHref,
  type ProfileScope,
} from './components/profile-scope';

function ProfileDetail({ scope }: { scope: ProfileScope }) {
  const t = useTranslations('ipProfiles');
  const fmt = useFormatter();
  const [openForIp, setOpenForIp] = useState<string | null>(null);
  const quickAddOpen = openForIp === scope.row.remote_addr;
  const setQuickAddOpen = (open: boolean) =>
    setOpenForIp(open ? scope.row.remote_addr : null);
  const valid = addressBits(scope.row.remote_addr) > 0;
  const groups = scope.row.groups ?? [];
  const visibleGroups = groups.slice(0, 2);
  const overflowCount = groups.length - visibleGroups.length;
  const requestCount = formatCompactCount(scope.row.total_requests, fmt);
  return (
    <Tabs defaultValue='risk' className='flex h-full min-h-0 flex-col gap-0'>
      <div className='shrink-0 border-b border-dashed bg-card px-4 pt-3.5 pb-3'>
        <div className='flex items-start justify-between gap-2'>
          <div className='min-w-0 flex-1'>
            <div className='flex items-center gap-1'>
              <h2
                className='font-mono text-sm font-semibold tracking-tight break-all leading-snug'
                title={scope.row.remote_addr}
              >
                {scope.row.remote_addr}
              </h2>
              <Button
                type='button'
                variant='ghost'
                size='icon'
                className='size-6 shrink-0 text-muted-foreground hover:text-foreground'
                title={t('copyIp')}
                aria-label={t('copyIp')}
                onClick={() => {
                  void copyTextToClipboard(scope.row.remote_addr).then(
                    (copied) => {
                      if (copied) {
                        toast.success(
                          t('copiedIp', { ip: scope.row.remote_addr }),
                        );
                      }
                    },
                  );
                }}
              >
                <Copy className='size-3.5' />
              </Button>
            </div>
            <div className='mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground tabular-nums'>
              {scope.row.region && (
                <>
                  <span>{scope.row.region}</span>
                  <span aria-hidden='true'>·</span>
                </>
              )}
              <span className='inline-flex items-center gap-1'>
                <span>{t('score')}</span>
                <ProfileScore assessment={scope.row.assessment} />
              </span>
              <span aria-hidden='true'>·</span>
              <span
                title={
                  requestCount.abbreviated ? requestCount.exact : undefined
                }
              >
                {t('totalRequestsInline', {
                  n: requestCount.display,
                })}
              </span>
            </div>
          </div>
        </div>

        {valid && (
          <div className='mt-2.5 flex flex-wrap items-center gap-1.5'>
            {visibleGroups.map((group) => (
              <Badge
                key={group.id}
                variant='neutral'
                className='max-w-full whitespace-normal break-all'
                asChild
              >
                <Link href={'/ip-groups/detail?id=' + group.id}>
                  {group.name}
                </Link>
              </Badge>
            ))}
            {overflowCount > 0 && (
              <Button
                type='button'
                variant='secondary'
                size='xs'
                className='h-5 rounded-full px-2 text-xs tabular-nums'
                onClick={() => setQuickAddOpen(true)}
              >
                {t('groupOverflow', { n: overflowCount })}
              </Button>
            )}
            {groups.length === 0 && (
              <Button
                type='button'
                variant='dashed'
                size='xs'
                className='h-5 rounded-full px-2 text-xs text-muted-foreground'
                onClick={() => setQuickAddOpen(true)}
              >
                <Plus className='size-3' />
                {t('joinGroup')}
              </Button>
            )}
          </div>
        )}

        {valid && (
          <div className='mt-3 flex items-center gap-2'>
            <Button size='sm' className='flex-1 whitespace-nowrap' asChild>
              <Link href={requestHref(scope)}>
                {t('request')}
                <ArrowUpRight className='size-3.5' />
              </Link>
            </Button>
            <Popover open={quickAddOpen} onOpenChange={setQuickAddOpen}>
              <PopoverTrigger asChild>
                <Button
                  type='button'
                  size='sm'
                  variant='dashed'
                  className='flex-1 whitespace-nowrap'
                  aria-expanded={quickAddOpen}
                  aria-controls='ip-profile-quick-add-panel'
                  data-testid='ip-profile-quick-add-toggle'
                >
                  <ShieldPlus className='size-3.5 text-muted-foreground' />
                  <span>{t('groupAction')}</span>
                  {groups.length > 0 && (
                    <Badge
                      variant='neutral'
                      className='ml-0.5 rounded-full px-1.5 py-0 text-xs tabular-nums'
                    >
                      {groups.length}
                    </Badge>
                  )}
                </Button>
              </PopoverTrigger>
              <PopoverContent
                id='ip-profile-quick-add-panel'
                data-testid='ip-profile-quick-add-panel'
                aria-label={t('groupPopoverTitle')}
                align='end'
                sideOffset={6}
                className='w-[340px] max-w-[calc(100vw-2rem)] p-3.5'
              >
                <div className='mb-2.5 min-w-0'>
                  <h3 className='text-xs font-semibold'>
                    {t('groupPopoverTitle')}
                  </h3>
                  <p className='mt-0.5 truncate font-mono text-xs text-muted-foreground'>
                    {scope.row.remote_addr}
                  </p>
                </div>
                <IPGroupQuickAddBody
                  key={scope.row.remote_addr}
                  ip={scope.row.remote_addr}
                  enabled={quickAddOpen}
                />
                <div className='mt-3 flex items-center justify-between gap-2 border-t border-dashed pt-2.5 text-xs'>
                  <span className='text-muted-foreground'>
                    {t('groupInstantHint')}
                  </span>
                  <Link
                    href='/ip-groups'
                    onClick={() => setQuickAddOpen(false)}
                    className='inline-flex items-center gap-1 font-medium text-primary hover:underline whitespace-nowrap'
                  >
                    {t('manageAllGroups')}
                    <ArrowUpRight className='size-3' />
                  </Link>
                </div>
              </PopoverContent>
            </Popover>
          </div>
        )}
      </div>

      <TabsList
        variant='line'
        className='w-full shrink-0 justify-start gap-4 border-b border-dashed px-4'
      >
        <TabsTrigger value='risk'>{t('portrait')}</TabsTrigger>
        <TabsTrigger
          value='stats'
          disabled={!valid}
          data-testid='ip-profile-tab-stats'
        >
          {t('stats')}
        </TabsTrigger>
      </TabsList>

      <div className='min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4'>
        <TabsContent value='risk' className='mt-0'>
          {valid ? (
            <RiskTab scope={scope} />
          ) : (
            <EmptyInline message={t('history')} />
          )}
        </TabsContent>
        <TabsContent value='stats' className='mt-0'>
          {valid && <TrafficTab scope={scope} />}
        </TabsContent>
      </div>
    </Tabs>
  );
}

function Profiles({
  initial,
  cutoff,
  hours,
}: {
  initial: string;
  cutoff?: string;
  hours: number;
}) {
  const t = useTranslations('ipProfiles');
  const td = useTranslations('requestDesk');
  const tc = useTranslations('common');
  const mobile = useIsMobile();
  const [draft, setDraft] = useState(initial);
  const [params, setParams] = useState<IPProfileFilters>({
    remote_addr: initial || undefined,
    until: cutoff,
    hours,
    page_size: 50,
  });
  const [generation, setGeneration] = useState(0);
  const [selected, setSelected] = useState('');
  const valid = validProfileSearch(params.remote_addr ?? '');
  const [visiblePage, setVisiblePage] = useState(0);
  const result = useInfiniteQuery({
    queryKey: ['openflare', 'access-logs', 'ip-profiles', params, generation],
    initialPageParam: { p: 0, until: params.until },
    queryFn: ({ pageParam }) =>
      AccessLogService.ipProfiles({ ...params, ...pageParam }),
    getNextPageParam: (last) =>
      last.has_more && last.items.length && last.page < 10000
        ? { p: last.page + 1, until: last.until }
        : undefined,
    enabled: valid,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const pages = result.data?.pages;
  const data = pages?.[0];
  const exportPage = pages?.[visiblePage];
  const hasUnavailableAssessment = Boolean(
    pages?.some((page) =>
      page.items.some((item) => item.assessment.status === 'unavailable'),
    ),
  );
  const current =
    pages
      ?.map((p) => p.items.find((r) => r.remote_addr === selected))
      .find(Boolean) ??
    (!mobile
      ? (data?.items.find((r) => r.remote_addr === params.remote_addr) ??
        data?.items[0])
      : undefined);
  const active =
    current && data ? (
      <ProfileDetail
        scope={{
          row: current,
          since: data.since,
          until: data.until,
          hours: params.hours ?? 24,
          action: params.waf_action,
        }}
      />
    ) : null;
  function apply(changes: IPProfileFilters) {
    setSelected('');
    setVisiblePage(0);
    setParams({ ...params, until: undefined, ...changes });
    setGeneration((n) => n + 1);
  }
  return (
    <PageContainer fillViewport className='gap-3 sm:gap-4'>
      <PageHeader
        icon={Fingerprint}
        title={t('title')}
        description={t('subtitle')}
        actions={
          <>
            <Button
              variant='outline'
              size='sm'
              disabled={!exportPage?.items.length}
              title={t('exportScope')}
              onClick={() =>
                exportPage &&
                exportProfilePage(exportPage, {
                  ...params,
                  p: exportPage.page,
                  until: visiblePage === 0 ? params.until : exportPage.until,
                })
              }
            >
              <Download className='size-4' />
              {t('export')}
            </Button>
            <Button
              variant='outline'
              size='sm'
              disabled={result.isFetching || !valid}
              onClick={() => apply({})}
            >
              <RefreshCw className='size-4' />
              {td('refresh')}
            </Button>
          </>
        }
      />
      <div className='flex flex-wrap items-center gap-2'>
        <form
          className='min-w-0 w-full sm:w-auto sm:flex-1 flex gap-2'
          onSubmit={(e) => {
            e.preventDefault();
            apply({ remote_addr: draft.trim() || undefined });
          }}
        >
          <SearchInput
            containerClassName='sm:w-auto flex-1 min-w-0'
            maxLength={64}
            aria-label={t('search')}
            value={draft}
            onValueChange={setDraft}
            onClear={() => apply({ remote_addr: undefined })}
            placeholder={t('search')}
          />
          <Button type='submit' variant='outline'>
            {t('submit')}
          </Button>
        </form>
        <Select
          value={String(params.hours)}
          onValueChange={(v) => apply({ hours: Number(v) })}
        >
          <SelectTrigger aria-label={td('time')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {[1, 6, 24, 168, 720].map((n) => (
                <SelectItem key={n} value={String(n)}>
                  {n <= 24 ? td('hours', { n }) : t('days', { n: n / 24 })}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
        <Select
          value={params.waf_action ?? 'any'}
          onValueChange={(v) =>
            apply({
              waf_action:
                v === 'any' ? undefined : (v as IPProfileFilters['waf_action']),
            })
          }
        >
          <SelectTrigger aria-label={td('waf_action')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectItem value='any'>{t('scope')}</SelectItem>
              {(['all', 'blocked', 'observed'] as const).map((k) => (
                <SelectItem key={k} value={k}>
                  {td(k)}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </div>
      {!valid ? (
        <ErrorInline message={t('invalid')} />
      ) : result.isPending ? (
        <LoadingStateWithBorder title={td('loading')} />
      ) : result.error && !data ? (
        <ErrorInline
          message={t('failed')}
          onRetry={() => void result.refetch()}
        />
      ) : (
        data &&
        pages &&
        (!data.items.length && data.page === 0 ? (
          <EmptyInline
            message={
              params.remote_addr || params.waf_action
                ? t('noMatch')
                : t('empty')
            }
          />
        ) : (
          <>
            {hasUnavailableAssessment && (
              <Alert
                role='status'
                data-testid='ip-profile-assessment-unavailable'
                className='flex flex-wrap items-center justify-between gap-2 border-warning/40 bg-warning/5 px-3 py-2 text-xs text-foreground'
              >
                <span className='flex min-w-0 items-center gap-2'>
                  <AlertCircle className='size-4 shrink-0 text-warning' />
                  <span>{t('unavailableHint')}</span>
                </span>
                <Button
                  type='button'
                  variant='dashed'
                  size='xs'
                  data-testid='ip-profile-assessment-retry'
                  disabled={result.isFetching}
                  onClick={() => void result.refetch()}
                >
                  <RefreshCw className='size-3' />
                  {tc('retry')}
                </Button>
              </Alert>
            )}
            <div className='grid flex-1 min-h-0 min-w-0 grid-rows-[minmax(0,1fr)] gap-4 md:grid-cols-[minmax(0,1fr)_clamp(19rem,32%,25rem)]'>
              <ProfileList
                pages={pages}
                active={current?.remote_addr}
                select={setSelected}
                onVisiblePage={setVisiblePage}
                more={result.hasNextPage}
                loading={result.isFetchingNextPage}
                failed={result.isFetchNextPageError}
                load={() => void result.fetchNextPage({ cancelRefetch: false })}
              />
              {mobile ? (
                <Sheet
                  open={!!active}
                  onOpenChange={(v) => {
                    if (!v) setSelected('');
                  }}
                >
                  <SheetContent className='flex flex-col gap-0 overflow-hidden p-0'>
                    <SheetHeader className='sr-only'>
                      <SheetTitle>{t('title')}</SheetTitle>
                    </SheetHeader>
                    <div className='flex min-h-0 flex-1 flex-col'>{active}</div>
                  </SheetContent>
                </Sheet>
              ) : (
                active && (
                  <aside className='flex min-h-0 min-w-0 flex-col'>
                    <Card className='flex min-h-0 flex-1 flex-col gap-0 overflow-hidden rounded-lg py-0'>
                      {active}
                    </Card>
                  </aside>
                )
              )}
            </div>
          </>
        ))
      )}
    </PageContainer>
  );
}
function FromSearch() {
  const query = useSearchParams();
  const ip = query.get('remote_addr') ?? '';
  return (
    <Profiles
      initial={ip}
      hours={query.get('hours') === '720' ? 720 : 24}
      cutoff={query.get('until') || undefined}
      key={query.toString()}
    />
  );
}
export default function IPProfilesPage() {
  const t = useTranslations('requestDesk');
  return (
    <RequireAdminAuth>
      <Suspense fallback={<LoadingStateWithBorder title={t('loading')} />}>
        <FromSearch />
      </Suspense>
    </RequireAdminAuth>
  );
}
