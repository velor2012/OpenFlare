import type { DefaultSearchDialogProps } from 'fumadocs-ui/components/dialog/search-default';
import { I18nProvider } from 'fumadocs-ui/contexts/i18n';
import { SearchProvider } from 'fumadocs-ui/contexts/search';
import { i18nProvider } from 'fumadocs-ui/i18n';
import { DocsLayout } from 'fumadocs-ui/layouts/docs';
import { baseOptions, translations } from '@/lib/layout.shared';
import { source } from '@/lib/source';

export default function EnglishDocsLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <I18nProvider {...i18nProvider(translations, 'en')}>
      <SearchProvider<DefaultSearchDialogProps>
        options={{ type: 'static', api: '/api/search/en.json' }}
      >
        <DocsLayout {...baseOptions('en')} tree={source.getPageTree('en')}>
          {children}
        </DocsLayout>
      </SearchProvider>
    </I18nProvider>
  );
}
