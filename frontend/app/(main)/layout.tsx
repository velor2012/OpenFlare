'use client';

import { motion } from 'motion/react';
import { usePathname } from 'next/navigation';
import { useSyncExternalStore } from 'react';
import { AppSidebar } from '@/components/layout/sidebar';
import { SiteHeader } from '@/components/layout/header';
import { VersionNoticeModal } from '@/components/layout/version-notice-modal';
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar';
import { useAuthRedirect } from '@/hooks/use-auth-redirect';

const FULL_WIDTH_STORAGE_KEY = 'openflare-full-width';
const fullWidthListeners = new Set<() => void>();
let fallbackFullWidth = false;
let fullWidthStorageBound = false;

function readStoredFullWidth(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  try {
    const next = window.localStorage.getItem(FULL_WIDTH_STORAGE_KEY) === 'true';
    fallbackFullWidth = next;
    return next;
  } catch {
    return fallbackFullWidth;
  }
}

function getServerFullWidthSnapshot(): boolean {
  return false;
}

function notifyFullWidthListeners() {
  for (const listener of fullWidthListeners) {
    listener();
  }
}

function handleFullWidthStorageEvent(event: StorageEvent) {
  if (event.key === null || event.key === FULL_WIDTH_STORAGE_KEY) {
    notifyFullWidthListeners();
  }
}

function subscribeFullWidth(listener: () => void): () => void {
  fullWidthListeners.add(listener);
  if (typeof window !== 'undefined' && !fullWidthStorageBound) {
    window.addEventListener('storage', handleFullWidthStorageEvent);
    fullWidthStorageBound = true;
  }
  return () => {
    fullWidthListeners.delete(listener);
    if (
      typeof window !== 'undefined' &&
      fullWidthStorageBound &&
      fullWidthListeners.size === 0
    ) {
      window.removeEventListener('storage', handleFullWidthStorageEvent);
      fullWidthStorageBound = false;
    }
  };
}

function setStoredFullWidth(value: boolean): void {
  fallbackFullWidth = value;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(
        FULL_WIDTH_STORAGE_KEY,
        value ? 'true' : 'false',
      );
    } catch {
      // Keep the in-memory state when browser storage is unavailable.
    }
  }
  notifyFullWidthListeners();
}

export default function MainLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const isFullWidth = useSyncExternalStore(
    subscribeFullWidth,
    readStoredFullWidth,
    getServerFullWidthSnapshot,
  );

  useAuthRedirect();

  return (
    <SidebarProvider
      className='h-screen overflow-hidden'
      style={
        {
          '--header-height': '60px',
        } as React.CSSProperties
      }
    >
      <AppSidebar />
      <SidebarInset className='flex flex-col min-w-0 h-screen overflow-hidden'>
        <SiteHeader
          isFullWidth={isFullWidth}
          onToggleFullWidth={setStoredFullWidth}
        />
        <VersionNoticeModal />
        <div className='flex flex-1 flex-col bg-background overflow-y-auto overflow-x-hidden overscroll-y-contain min-w-0 hide-scrollbar'>
          <div
            data-full-width={isFullWidth}
            className={`w-full has-[[data-viewport-page]]:h-full has-[[data-viewport-page]]:shrink-0 mx-auto px-4 sm:px-6 md:px-8 lg:px-12 min-w-0 transition-all duration-300 ease-in-out ${!isFullWidth ? 'max-w-[1320px]' : 'max-w-full'}`}
          >
            <motion.div
              key={pathname}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{
                duration: 0.5,
                ease: 'easeOut',
              }}
              className='w-full has-[[data-viewport-page]]:h-full'
            >
              {children}
            </motion.div>
          </div>
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
