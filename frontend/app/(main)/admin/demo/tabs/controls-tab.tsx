'use client';

// Copyright 2026 Arctel.net
// SPDX-License-Identifier: AGPL-3.0-only

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Code } from 'lucide-react';

import {
  DisclosureSection,
  MoreOptionsToggle,
  SectionCard,
} from '@/components/common';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

export function ControlsTab() {
  const rt = useTranslations('runtime');
  const t = useTranslations('admin.demo.controls');
  const [formData, setFormData] = useState({
    name: '',
    category: 'database',
    retryCount: '0',
    allowNotify: false,
  });
  const [compactOpen, setCompactOpen] = useState(false);

  const modifiedAdvancedCount =
    (formData.retryCount !== '0' ? 1 : 0) + (formData.allowNotify ? 1 : 0);

  return (
    <div className='grid grid-cols-1 lg:grid-cols-2 gap-6'>
      <SectionCard
        title={t('formDemoTitle')}
        description={t('formDemoDesc')}
        contentClassName='space-y-4'
      >
        <div className='space-y-1.5'>
          <Label
            htmlFor='task-name'
            className='text-xs font-medium text-foreground'
          >
            {t('taskName')}
          </Label>
          <Input
            id='task-name'
            value={formData.name}
            onChange={(e) =>
              setFormData((prev) => ({ ...prev, name: e.target.value }))
            }
            placeholder={t('taskNamePlaceholder')}
            className='h-8 text-xs bg-background'
          />
          <p className='text-[11px] text-muted-foreground'>
            {t('taskNameHint')}
          </p>
        </div>

        <div className='space-y-1.5'>
          <Label className='text-xs font-medium text-foreground'>
            {t('taskCategory')}
          </Label>
          <Select
            value={formData.category}
            onValueChange={(val) =>
              setFormData((prev) => ({ ...prev, category: val }))
            }
          >
            <SelectTrigger className='h-8 text-xs bg-background'>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value='database'>{t('categoryDatabase')}</SelectItem>
              <SelectItem value='sync'>{t('categorySync')}</SelectItem>
              <SelectItem value='cleanup'>{t('categoryCleanup')}</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <DisclosureSection
          variant='plain'
          title={t('advancedTitle')}
          summary={t('advancedSummary')}
          activeCount={modifiedAdvancedCount}
          triggerTestId='demo-advanced-toggle'
          badgeTestId='demo-advanced-badge'
          contentClassName='space-y-4'
        >
          <div className='space-y-1.5'>
            <Label
              htmlFor='retry-count'
              className='text-xs font-medium text-foreground'
            >
              {t('retryCount')}
            </Label>
            <Input
              id='retry-count'
              type='number'
              min={0}
              max={10}
              value={formData.retryCount}
              onChange={(e) =>
                setFormData((prev) => ({
                  ...prev,
                  retryCount: e.target.value,
                }))
              }
              className='h-8 w-32 text-xs tabular-nums bg-background'
            />
            <p className='text-[11px] text-muted-foreground'>
              {t('retryCountHint')}
            </p>
          </div>

          <div className='flex items-start gap-2.5 rounded-lg border bg-muted/20 p-3'>
            <Checkbox
              id='allow-notify'
              checked={formData.allowNotify}
              onCheckedChange={(checked) =>
                setFormData((prev) => ({
                  ...prev,
                  allowNotify: checked === true,
                }))
              }
              className='mt-0.5'
            />
            <div className='grid gap-1'>
              <label
                htmlFor='allow-notify'
                className='text-xs font-medium text-foreground cursor-pointer select-none leading-none'
              >
                {t('allowNotify')}
              </label>
              <p className='text-[11px] text-muted-foreground leading-normal'>
                {t('allowNotifyDesc')}
              </p>
            </div>
          </div>
        </DisclosureSection>

        <div className='border-t pt-3 space-y-2'>
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <div className='text-[11px] font-semibold text-muted-foreground uppercase tracking-wider'>
              {t('buttonStyles')}
            </div>
            <MoreOptionsToggle
              open={compactOpen}
              onToggle={() => setCompactOpen((prev) => !prev)}
              controlsId='demo-compact-more'
              activeCount={modifiedAdvancedCount}
              testId='demo-compact-toggle'
            />
          </div>
          {compactOpen ? (
            <p
              id='demo-compact-more'
              className='text-[11px] text-muted-foreground'
            >
              {t('compactToggleHint')}
            </p>
          ) : null}
          <div className='flex flex-wrap items-center gap-2'>
            <Button size='sm' className='h-8 text-xs'>
              {t('primaryButton')}
            </Button>
            <Button variant='secondary' size='sm' className='h-8 text-xs'>
              {t('secondaryButton')}
            </Button>
            <Button variant='outline' size='sm' className='h-8 text-xs'>
              {t('outlineButton')}
            </Button>
            <Button variant='dashed' size='sm' className='h-8 text-xs'>
              {t('outlineButton')} (dashed)
            </Button>
            <Button variant='ghost' size='sm' className='h-8 text-xs'>
              {t('ghostButton')}
            </Button>
          </div>
        </div>
      </SectionCard>

      <SectionCard
        icon={Code}
        title={t('formDesignSpec')}
        className='bg-muted/20'
        contentClassName='space-y-4 text-xs text-muted-foreground'
      >
        <div className='space-y-2 leading-relaxed'>
          <p className='font-semibold text-foreground text-[11px]'>
            {t('spec.unifiedHeight')}
          </p>
          <p>
            {rt('inputs_fabee312')}
            <code className='bg-muted px-1 py-0.5 rounded font-mono'>
              Input
            </code>
            {rt('and_selectors_e4875cdf')}
            <code className='bg-muted px-1 py-0.5 rounded font-mono'>
              SelectTrigger
            </code>
            {rt('should_share_the_compact_height_f1fe2218')}{' '}
            <code className='bg-muted px-1 py-0.5 rounded font-mono'>h-8</code>
            {rt('with_font_size_e7c29991')}{' '}
            <code className='bg-muted px-1 py-0.5 rounded font-mono'>
              text-xs
            </code>
            {rt('and_use_ca398a12')}{' '}
            <code className='bg-muted px-1 py-0.5 rounded font-mono'>
              shadow-none
            </code>{' '}
            {rt('to_remove_overlapping_native_shadows_dd65b475')}
          </p>

          <p className='font-semibold text-foreground text-[11px] pt-1'>
            {t('spec.checkboxAlignment')}
          </p>
          <p>
            {rt('align_checkboxes_toward_the_top_left_using_092dcef0')}{' '}
            <code className='bg-muted px-1 py-0.5 rounded font-mono'>
              flex items-start gap-2.5
            </code>{' '}
            {rt('add_bf15da3a')}{' '}
            <code className='bg-muted px-1 py-0.5 rounded font-mono'>
              mt-0.5
            </code>
            {rt('to_the_checkbox_so_multiline_descriptions_stay_1bb85c4b')}
          </p>

          <p className='font-semibold text-foreground text-[11px] pt-1'>
            {t('spec.buttonStrategy')}
          </p>
          <p>
            {rt('use_the_default_primary_or_secondary_db7513e5')}{' '}
            <code className='bg-muted px-1 py-0.5 rounded font-mono'>
              {'variant="secondary"'}
            </code>{' '}
            {rt('button_for_forms_and_create_save_actions_a657dba8')}{' '}
            <code className='bg-muted px-1 py-0.5 rounded font-mono'>
              h-8 text-xs
            </code>
            {rt('outline_buttons_must_include_the_66ace005')}{' '}
            <code className='bg-muted px-1 py-0.5 rounded font-mono'>
              border shadow-none
            </code>{' '}
            {rt('class_43eff5ff')}
          </p>

          <p className='font-semibold text-foreground text-[11px] pt-1'>
            {t('spec.progressiveDisclosure')}
          </p>
          <p>{t('spec.progressiveDisclosureDesc')}</p>
        </div>
      </SectionCard>
    </div>
  );
}
