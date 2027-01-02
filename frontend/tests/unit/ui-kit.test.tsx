import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import {
  ConfirmDialog,
  DisclosureSection,
  MoreOptionsToggle,
  SearchInput,
} from '@/components/common';
import { CodeBlock } from '@/components/ui/code-block';
import enMessages from '@/messages/en.json';

function renderWithIntl(ui: ReactNode) {
  return render(
    <NextIntlClientProvider locale='en' messages={enMessages} timeZone='UTC'>
      {ui}
    </NextIntlClientProvider>,
  );
}

describe('Project UI component library', () => {
  it('updates and clears SearchInput value through user interaction', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    const onClear = vi.fn();

    const { rerender } = renderWithIntl(
      <SearchInput
        value=''
        onValueChange={onValueChange}
        onClear={onClear}
        placeholder='Filter items'
      />,
    );

    const input = screen.getByPlaceholderText('Filter items');
    await user.type(input, 'edge');
    expect(onValueChange).toHaveBeenCalled();
    expect(
      screen.queryByRole('button', { name: 'Close' }),
    ).not.toBeInTheDocument();

    rerender(
      <NextIntlClientProvider locale='en' messages={enMessages} timeZone='UTC'>
        <SearchInput
          value='edge'
          onValueChange={onValueChange}
          onClear={onClear}
          placeholder='Filter items'
        />
      </NextIntlClientProvider>,
    );

    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(onValueChange).toHaveBeenLastCalledWith('');
    expect(onClear).toHaveBeenCalledTimes(1);
  });

  it('handles ConfirmDialog confirmation and loading state', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    const onOpenChange = vi.fn();

    const { rerender } = renderWithIntl(
      <ConfirmDialog
        open
        onOpenChange={onOpenChange}
        title='Delete certificate?'
        description='This action cannot be undone.'
        onConfirm={onConfirm}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);

    rerender(
      <NextIntlClientProvider locale='en' messages={enMessages} timeZone='UTC'>
        <ConfirmDialog
          open
          loading
          onOpenChange={onOpenChange}
          title='Delete certificate?'
          onConfirm={onConfirm}
        />
      </NextIntlClientProvider>,
    );

    expect(screen.getByRole('button', { name: 'Delete' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
  });

  it('copies CodeBlock contents safely without throwing when clipboard fails', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });

    renderWithIntl(<CodeBlock code='pnpm test' language='bash' />);

    await user.click(screen.getByRole('button', { name: 'Copied' }));
    expect(writeText).toHaveBeenCalledWith('pnpm test');
  });

  it('toggles DisclosureSection content and shows active count badge', async () => {
    const user = userEvent.setup();

    renderWithIntl(
      <DisclosureSection
        title='Advanced options'
        activeCount={2}
        triggerTestId='disclosure-trigger'
        badgeTestId='disclosure-badge'
      >
        <div data-testid='disclosure-body'>Hidden content</div>
      </DisclosureSection>,
    );

    const trigger = screen.getByTestId('disclosure-trigger');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByTestId('disclosure-badge')).toHaveTextContent(
      '2 modified',
    );
    expect(screen.queryByTestId('disclosure-body')).not.toBeInTheDocument();

    await user.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByTestId('disclosure-body')).toBeVisible();

    await user.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });

  it('auto-expands uncontrolled DisclosureSection when hasError becomes true', () => {
    const { rerender } = renderWithIntl(
      <DisclosureSection
        hasError={false}
        triggerTestId='error-disclosure-trigger'
        badgeTestId='error-disclosure-badge'
      >
        <div data-testid='error-disclosure-body'>Error details</div>
      </DisclosureSection>,
    );

    expect(screen.getByTestId('error-disclosure-trigger')).toHaveAttribute(
      'aria-expanded',
      'false',
    );

    rerender(
      <NextIntlClientProvider locale='en' messages={enMessages} timeZone='UTC'>
        <DisclosureSection
          hasError
          triggerTestId='error-disclosure-trigger'
          badgeTestId='error-disclosure-badge'
        >
          <div data-testid='error-disclosure-body'>Error details</div>
        </DisclosureSection>
      </NextIntlClientProvider>,
    );

    expect(screen.getByTestId('error-disclosure-trigger')).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(screen.getByTestId('error-disclosure-body')).toBeVisible();
    expect(screen.getByTestId('error-disclosure-badge')).toHaveTextContent(
      'Validation error',
    );
  });

  it('toggles MoreOptionsToggle and exposes aria state and count', async () => {
    const user = userEvent.setup();
    const onToggle = vi.fn();

    const { rerender } = renderWithIntl(
      <MoreOptionsToggle
        open={false}
        onToggle={onToggle}
        controlsId='extra-panel'
        activeCount={1}
        testId='more-toggle'
      />,
    );

    const toggle = screen.getByTestId('more-toggle');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveAttribute('aria-controls', 'extra-panel');
    expect(toggle).toHaveTextContent('More options');
    expect(toggle).toHaveTextContent('1');

    await user.click(toggle);
    expect(onToggle).toHaveBeenCalledTimes(1);

    rerender(
      <NextIntlClientProvider locale='en' messages={enMessages} timeZone='UTC'>
        <MoreOptionsToggle
          open
          onToggle={onToggle}
          controlsId='extra-panel'
          testId='more-toggle'
        />
      </NextIntlClientProvider>,
    );

    expect(screen.getByTestId('more-toggle')).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(screen.getByTestId('more-toggle')).toHaveTextContent(
      'Fewer options',
    );
  });
});
