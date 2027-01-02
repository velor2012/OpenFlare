import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { MotionConfig } from 'motion/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import MainLayout from '@/app/(main)/layout';
import en from '@/messages/en.json';

const STORAGE_KEY = 'openflare-full-width';

vi.mock('next/navigation', () => ({
  usePathname: () => '/',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

vi.mock('next-themes', () => ({
  useTheme: () => ({ setTheme: vi.fn(), resolvedTheme: 'light' }),
}));

vi.mock('@/hooks/use-auth-redirect', () => ({
  useAuthRedirect: () => {},
}));

vi.mock('@/hooks/use-public-config', () => ({
  usePublicConfig: () => ({ config: null }),
}));

vi.mock('@/contexts/user-context', () => ({
  useUser: () => ({ user: null }),
}));

vi.mock('@/components/layout/sidebar', () => ({
  AppSidebar: () => null,
}));

vi.mock('@/components/layout/version-notice-modal', () => ({
  VersionNoticeModal: () => null,
}));

vi.mock('@/components/layout/inbox-bell', () => ({
  InboxBell: () => null,
}));

vi.mock('@/components/layout/search-dialog', () => ({
  SearchDialog: () => null,
}));

vi.mock('@/components/common/language-switcher', () => ({
  LanguageSwitcher: () => null,
}));

vi.mock('@/components/common/sensitive', () => ({
  SensitiveVisibilityToggle: () => null,
}));

vi.mock('@/components/ui/sidebar', () => ({
  SidebarProvider: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  SidebarInset: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  SidebarTrigger: () => null,
}));

function createMemoryStorage() {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key: string) => store.get(key) ?? null,
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    removeItem: (key: string) => {
      store.delete(key);
    },
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
  } satisfies Storage;
}

function renderMainLayout() {
  return render(
    <MotionConfig reducedMotion='always'>
      <NextIntlClientProvider locale='en' messages={en} timeZone='UTC'>
        <MainLayout>
          <div data-testid='page-child'>content</div>
        </MainLayout>
      </NextIntlClientProvider>
    </MotionConfig>,
  );
}

describe('MainLayout full-width persistence', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage());
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('persists full-width preference in localStorage and restores it on remount', () => {
    const first = renderMainLayout();
    const toggle = screen.getByTestId('header-full-width-toggle');
    const getContentWrapper = () =>
      screen.getByTestId('page-child').closest('[data-full-width]');

    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    expect(getContentWrapper()).toHaveAttribute('data-full-width', 'false');
    expect(getContentWrapper()).toHaveClass('max-w-[1320px]');

    fireEvent.click(toggle);

    expect(window.localStorage.getItem(STORAGE_KEY)).toBe('true');
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect(getContentWrapper()).toHaveAttribute('data-full-width', 'true');
    expect(getContentWrapper()).toHaveClass('max-w-full');

    first.unmount();

    renderMainLayout();
    const restoredToggle = screen.getByTestId('header-full-width-toggle');
    expect(restoredToggle).toHaveAttribute('aria-pressed', 'true');
    expect(getContentWrapper()).toHaveAttribute('data-full-width', 'true');
    expect(getContentWrapper()).toHaveClass('max-w-full');
  });

  it('syncs across tabs via storage events and survives localStorage errors', () => {
    window.localStorage.setItem(STORAGE_KEY, 'false');
    renderMainLayout();

    const toggle = screen.getByTestId('header-full-width-toggle');
    const getContentWrapper = () =>
      screen.getByTestId('page-child').closest('[data-full-width]');

    expect(toggle).toHaveAttribute('aria-pressed', 'false');

    act(() => {
      window.localStorage.setItem(STORAGE_KEY, 'true');
      window.dispatchEvent(
        new StorageEvent('storage', { key: STORAGE_KEY, newValue: 'true' }),
      );
    });

    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect(getContentWrapper()).toHaveClass('max-w-full');

    vi.spyOn(window.localStorage, 'getItem').mockImplementation(() => {
      throw new Error('storage disabled');
    });
    vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => {
      throw new Error('storage disabled');
    });

    fireEvent.click(toggle);

    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    expect(getContentWrapper()).toHaveClass('max-w-[1320px]');
  });
});
