'use client';

// Copyright 2026 Arctel.net
// SPDX-License-Identifier: AGPL-3.0-only

import { useTranslations } from 'next-intl';
import { Code, Cpu, Database, HardDrive } from 'lucide-react';

import { SectionCard } from '@/components/common';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';

export function DashboardTab() {
  const t = useTranslations('admin.demo.dashboard');

  return (
    <div className='space-y-6'>
      <div className='grid grid-cols-1 md:grid-cols-3 gap-4'>
        <Card>
          <CardHeader className='flex flex-row items-center justify-between pb-2'>
            <span className='text-xs font-medium text-muted-foreground'>
              {t('cpuUsage')}
            </span>
            <Cpu aria-hidden='true' className='size-4 text-primary' />
          </CardHeader>
          <CardContent className='space-y-2'>
            <div className='text-2xl font-semibold tracking-tight tabular-nums'>
              42.8 %
            </div>
            <Progress value={42.8} className='h-1.5' />
            <p className='text-[11px] text-muted-foreground flex items-center gap-1.5'>
              <span
                aria-hidden='true'
                className='size-1.5 rounded-full bg-success inline-block'
              />
              {t('cpuStatus')}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className='flex flex-row items-center justify-between pb-2'>
            <span className='text-xs font-medium text-muted-foreground'>
              {t('storageUsage')}
            </span>
            <HardDrive aria-hidden='true' className='size-4 text-primary' />
          </CardHeader>
          <CardContent className='space-y-2'>
            <div className='text-2xl font-semibold tracking-tight tabular-nums'>
              72.4 GB{' '}
              <span className='text-xs font-normal text-muted-foreground'>
                / 100 GB
              </span>
            </div>
            <Progress value={72.4} className='h-1.5' />
            <p className='text-[11px] text-muted-foreground'>
              {t('storageStatus')}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className='flex flex-row items-center justify-between pb-2'>
            <span className='text-xs font-medium text-muted-foreground'>
              {t('database')}
            </span>
            <Database aria-hidden='true' className='size-4 text-primary' />
          </CardHeader>
          <CardContent className='space-y-2'>
            <div className='text-2xl font-semibold tracking-tight'>
              PostgreSQL{' '}
              <span className='text-xs font-normal text-muted-foreground font-mono'>
                (v16.2)
              </span>
            </div>
            <div className='flex items-center gap-3 text-xs text-muted-foreground'>
              <div>
                {t('activeConnections')}{' '}
                <span className='font-semibold text-foreground tabular-nums'>
                  12
                </span>
              </div>
              <div>
                {t('totalTables')}{' '}
                <span className='font-semibold text-foreground tabular-nums'>
                  34
                </span>
              </div>
            </div>
            <p className='text-[11px] text-muted-foreground'>{t('dbStatus')}</p>
          </CardContent>
        </Card>
      </div>

      <SectionCard
        icon={Code}
        title={t('dashboardDesignSpec')}
        className='bg-muted/20'
        contentClassName='space-y-4'
      >
        <ul className='list-disc pl-4 text-xs text-muted-foreground space-y-1.5'>
          <li>
            {t('spec.dashedBorder')}
            <code className='bg-muted px-1 py-0.5 rounded font-mono'>
              border shadow-none
            </code>
            {t('spec.dashedBorder2')}
          </li>
          <li>
            {t('spec.headerLayout')}
            <code className='bg-muted px-1 py-0.5 rounded font-mono'>
              flex flex-row items-center justify-between pb-2
            </code>{' '}
            {t('spec.headerLayout2')}
          </li>
          <li>
            {t('spec.valueStyle')}
            <code className='bg-muted px-1 py-0.5 rounded font-mono'>
              text-2xl font-semibold tracking-tight tabular-nums
            </code>{' '}
            {t('spec.valueStyle2')}
          </li>
          <li>
            {t('spec.progressBar')}
            <code className='bg-muted px-1 py-0.5 rounded font-mono'>
              h-1.5
            </code>{' '}
            {t('spec.progressBar2')}
          </li>
          <li>
            {t('spec.secondaryText')}
            <code className='bg-muted px-1 py-0.5 rounded font-mono'>
              text-[11px] text-muted-foreground
            </code>{' '}
            {t('spec.secondaryText2')}
          </li>
        </ul>
      </SectionCard>
    </div>
  );
}
