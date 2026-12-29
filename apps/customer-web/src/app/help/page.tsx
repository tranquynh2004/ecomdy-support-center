import { connection } from 'next/server';
import { HelpHome } from '../../features/help/help-home';
import { listArticles } from '../../lib/help-api';

export default async function HelpHomePage() {
  await connection();
  const [articles, popular] = await Promise.all([
    listArticles(),
    listArticles({ sort: 'popular' }),
  ]);
  return <HelpHome articles={articles} popular={popular} />;
}
