import { createFromSource } from 'fumadocs-core/search/server';
import { i18n } from '@/lib/i18n';
import { source } from '@/lib/source';

export const revalidate = false;

const searchByLocale = new Map<string, ReturnType<typeof createFromSource>>(
  i18n.languages.map((locale) => [
    locale,
    createFromSource({
      ...source,
      _i18n: undefined,
      getPages: () => source.getPages(locale),
    } as typeof source),
  ]),
);

export function generateStaticParams() {
  return i18n.languages.map((locale) => ({ file: `${locale}.json` }));
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ file: string }> },
) {
  const { file } = await params;
  const api = searchByLocale.get(file.replace(/\.json$/, ''));
  if (!api) return new Response('Not found', { status: 404 });
  return api.staticGET();
}
