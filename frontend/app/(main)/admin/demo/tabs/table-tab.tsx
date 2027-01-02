'use client';

// Copyright 2026 Arctel.net
// SPDX-License-Identifier: AGPL-3.0-only

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Code, ListFilter, Pencil, Plus, Trash2 } from 'lucide-react';

import {
  DataTableFrame,
  ListActionButton,
  ListActions,
  SearchInput,
  SectionCard,
  StatusBadge,
} from '@/components/common';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

export function TableTab() {
  const rt = useTranslations('runtime');
  const t = useTranslations('admin.demo.table');
  const [keyword, setKeyword] = useState('');

  const mockTableData = [
    {
      id: 'TX-1002',
      name: t('mockData.syncExport'),
      type: t('mockType.dataSync'),
      status: 'success' as const,
      duration: '1.2s',
      time: '2026-06-15 14:22',
    },
    {
      id: 'TX-1003',
      name: t('mockData.dbBackup'),
      type: t('mockType.dbOps'),
      status: 'running' as const,
      duration: t('mockDuration.running'),
      time: '2026-06-15 15:00',
    },
    {
      id: 'TX-1004',
      name: t('mockData.s3Cleanup'),
      type: t('mockType.diskCleanup'),
      status: 'failed' as const,
      duration: '0.4s',
      time: '2026-06-15 10:05',
    },
  ];

  const rows = keyword.trim()
    ? mockTableData.filter((row) =>
        row.name.toLowerCase().includes(keyword.trim().toLowerCase()),
      )
    : mockTableData;

  return (
    <div className='space-y-6'>
      <DataTableFrame
        toolbar={
          <>
            <div className='flex items-center gap-2'>
              <SearchInput
                value={keyword}
                onValueChange={setKeyword}
                placeholder={t('searchPlaceholder')}
                className='h-8 text-xs'
              />
              <Button variant='outline' size='sm' className='h-8 text-xs'>
                <ListFilter aria-hidden='true' className='size-3' />
                {t('filter')}
              </Button>
            </div>
            <Button size='sm' className='h-8 text-xs'>
              <Plus aria-hidden='true' className='size-3.5' />
              {t('newTask')}
            </Button>
          </>
        }
      >
        <Table className='w-full caption-bottom text-sm min-w-full'>
          <TableHeader className='bg-muted/40'>
            <TableRow className='hover:bg-transparent'>
              <TableHead className='w-[100px] text-xs font-semibold'>
                {t('columns.taskId')}
              </TableHead>
              <TableHead className='text-xs font-semibold'>
                {t('columns.taskName')}
              </TableHead>
              <TableHead className='w-[120px] text-xs font-semibold'>
                {t('columns.taskType')}
              </TableHead>
              <TableHead className='w-[100px] text-xs font-semibold'>
                {t('columns.status')}
              </TableHead>
              <TableHead className='w-[100px] text-xs font-semibold'>
                {t('columns.duration')}
              </TableHead>
              <TableHead className='w-[150px] text-xs font-semibold'>
                {t('columns.triggerTime')}
              </TableHead>
              <TableHead className='w-[96px] text-xs font-semibold text-center'>
                {t('columns.actions')}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow
                key={row.id}
                className='hover:bg-muted/20 transition-colors'
              >
                <TableCell className='font-mono text-xs font-semibold'>
                  {row.id}
                </TableCell>
                <TableCell className='text-xs font-medium text-foreground'>
                  {row.name}
                </TableCell>
                <TableCell className='text-xs text-muted-foreground'>
                  {row.type}
                </TableCell>
                <TableCell>
                  {row.status === 'success' && (
                    <StatusBadge tone='success'>
                      {t('status.success')}
                    </StatusBadge>
                  )}
                  {row.status === 'running' && (
                    <StatusBadge tone='info' dot pulse>
                      {t('status.running')}
                    </StatusBadge>
                  )}
                  {row.status === 'failed' && (
                    <StatusBadge tone='destructive'>
                      {t('status.failed')}
                    </StatusBadge>
                  )}
                </TableCell>
                <TableCell className='text-xs text-muted-foreground font-mono tabular-nums'>
                  {row.duration}
                </TableCell>
                <TableCell className='text-xs text-muted-foreground tabular-nums'>
                  {row.time}
                </TableCell>
                <TableCell className='text-center'>
                  <ListActions>
                    <ListActionButton icon={Pencil} label={t('edit')} />
                    <ListActionButton
                      icon={Trash2}
                      label={t('delete')}
                      tone='destructive'
                    />
                  </ListActions>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </DataTableFrame>

      <SectionCard
        icon={Code}
        title={t('tableDesignSpec')}
        className='bg-muted/20'
        contentClassName='space-y-4'
      >
        <ul className='list-disc pl-4 text-xs text-muted-foreground space-y-1.5'>
          <li>
            {t('spec.container')}
            <code className='bg-muted px-1 py-0.5 rounded font-mono'>
              border rounded-lg overflow-hidden bg-background
            </code>
            {rt('sentence_end')}
          </li>
          <li>
            {t('spec.headerBg')}
            <code className='bg-muted px-1 py-0.5 rounded font-mono'>
              bg-muted/40
            </code>
            {t('spec.headerStyle')}
            <code className='bg-muted px-1 py-0.5 rounded font-mono'>
              text-xs font-semibold
            </code>
            {rt('sentence_end')}
          </li>
          <li>
            {t('spec.cellDivider')}
            <code className='bg-muted px-1 py-0.5 rounded font-mono'>
              border-b
            </code>
            {t('spec.rowHover')}
            <code className='bg-muted px-1 py-0.5 rounded font-mono'>
              hover:bg-muted/20 transition-colors
            </code>
            {rt('sentence_end')}
          </li>
          <li>
            {t('spec.monoFont')}
            <code className='bg-muted px-1 py-0.5 rounded font-mono'>
              font-mono text-xs tabular-nums
            </code>
            {rt('sentence_end')}
          </li>
          <li>
            {t('spec.badgeStyle')}
            <code className='bg-muted px-1 py-0.5 rounded font-mono'>
              tone=&apos;success|info|warning|destructive|neutral&apos;
            </code>
            {t('spec.badgeStyle2')}
          </li>
          <li>
            {t('spec.rowActions')}
            <code className='bg-muted px-1 py-0.5 rounded font-mono'>
              ListActions / ListActionButton
            </code>
            {t('spec.rowActions2')}
          </li>
        </ul>
      </SectionCard>
    </div>
  );
}
