import type { Metadata } from 'next';
import { ServicePage } from '../../../features/help/service-page';
import { listArticles } from '../../../lib/help-api';

export const metadata: Metadata = { title: 'All help articles' };

export default async function AllArticlesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[]; sort?: string | string[] }>;
}) {
  const { q, sort } = await searchParams;
  const byUpdate = sort === 'updated';
  const articles = await listArticles({ sort: byUpdate ? 'updated' : 'order' });
  return (
    <ServicePage
      title={byUpdate ? 'Recently updated' : 'All help articles'}
      articles={articles}
      initialQuery={typeof q === 'string' ? q : undefined}
    />
  );
}
