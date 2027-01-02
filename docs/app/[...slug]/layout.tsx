import type { DefaultSearchDialogProps } from 'fumadocs-ui/components/dialog/search-default';
import { I18nProvider } from 'fumadocs-ui/contexts/i18n';
import { SearchProvider } from 'fumadocs-ui/contexts/search';
import { DocsLayout } from 'fumadocs-ui/layouts/docs';
import { i18nProvider } from 'fumadocs-ui/i18n';
import { baseOptions, translations } from '@/lib/layout.shared';
import { source } from '@/lib/source';

export default function ChineseDocsLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <I18nProvider {...i18nProvider(translations, 'zh')}>
      <SearchProvider<DefaultSearchDialogProps>
        options={{ type: 'static', api: '/api/search/zh.json' }}
      >
        <DocsLayout {...baseOptions('zh')} tree={source.getPageTree('zh')}>
          {children}
        </DocsLayout>
      </SearchProvider>
    </I18nProvider>
  );
}
