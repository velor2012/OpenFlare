// Copyright 2026 Arctel.net
// SPDX-License-Identifier: AGPL-3.0-only

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { TooltipProvider } from '@/components/ui/tooltip';
import services from '@/lib/services';
import type { AutomationAuditEntry } from '@/lib/services/automation';
import messages from '@/messages/zh-CN.json';

import SecurityAuditPage from './page';

const sampleEntry: AutomationAuditEntry = {
  request_id: 'req-1',
  user_id: '1',
  username: 'admin',
  grant_id: 'grant-1',
  transport: 'cli',
  client_ip: '127.0.0.1',
  operation_id: 'openflare_zone_create',
  effect: 'write',
  method: 'POST',
  path: '/api/v1/automation/zones',
  target_summary: 'root_domain=example.com',
  idempotency_key_hash: 'hash-1',
  idempotent_replayed: false,
  status_code: 200,
  error_code: '',
  duration_ms: 42,
  created_at: '2027-01-02T10:00:00Z',
};

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale='zh-CN' messages={messages}>
        <TooltipProvider>
          <SecurityAuditPage />
        </TooltipProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('SecurityAuditPage cleanup', () => {
  it('places delete icon button before refresh, validates days, and cleans up records', async () => {
    const listSpy = vi
      .spyOn(services.automation, 'listAudit')
      .mockResolvedValue({ total: 1, results: [sampleEntry] });
    const cleanupSpy = vi
      .spyOn(services.automation, 'cleanupAudit')
      .mockResolvedValue({ deleted: 1 });

    renderPage();

    await waitFor(() =>
      expect(screen.getByText('openflare_zone_create')).toBeInTheDocument(),
    );

    const cleanupBtn = screen.getByTestId('security-audit-cleanup-button');
    expect(cleanupBtn).toHaveAttribute(
      'aria-label',
      messages.automation.audit.cleanupAction,
    );
    expect(cleanupBtn.nextElementSibling).toHaveTextContent(
      messages.automation.audit.refresh,
    );

    fireEvent.click(cleanupBtn);
    const dialog = await screen.findByTestId('security-audit-cleanup-dialog');
    const input = screen.getByTestId(
      'security-audit-cleanup-days-input',
    ) as HTMLInputElement;
    expect(input.value).toBe('30');

    // Negative value is rejected inline without calling API.
    fireEvent.change(input, { target: { value: '-3' } });
    fireEvent.click(
      screen.getByTestId('security-audit-cleanup-confirm-button'),
    );
    expect(
      screen.getByTestId('security-audit-cleanup-error'),
    ).toBeInTheDocument();
    expect(cleanupSpy).not.toHaveBeenCalled();

    // Selecting "0 days (all)" clears error and updates preview.
    fireEvent.click(screen.getByTestId('security-audit-cleanup-preset-0'));
    expect(input.value).toBe('0');
    expect(
      screen.queryByTestId('security-audit-cleanup-error'),
    ).not.toBeInTheDocument();
    expect(
      screen.getByTestId('security-audit-cleanup-preview'),
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByTestId('security-audit-cleanup-confirm-button'),
    );
    await waitFor(() => expect(cleanupSpy).toHaveBeenCalledWith(0));
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    await waitFor(() => expect(listSpy.mock.calls.length).toBeGreaterThan(1));
  });
});
