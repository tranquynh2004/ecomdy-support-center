import { connection } from 'next/server';
import { HelpHome } from '../../features/help/help-home';
import { getCategories, listArticles } from '../../lib/help-api';

export default async function HelpHomePage() {
  await connection();
  const [categories, articles, popular] = await Promise.all([
    getCategories(),
    listArticles(),
    listArticles({ sort: 'popular' }),
  ]);
  return <HelpHome categories={categories} articles={articles} popular={popular} />;
}
