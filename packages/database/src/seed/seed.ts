import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Db } from 'mongodb';
import {
  HELP_ARTICLES,
  HELP_CATEGORIES,
  type HelpArticleDoc,
  type HelpCategoryDoc,
} from '../modules/help-center/documents';
import { helpCenterSeed } from './help-center.data';

interface KellyData {
  helpServices: (Omit<HelpCategoryDoc, '_id' | 'order'> & { id: string })[];
  articles: {
    id: string;
    slug: string;
    serviceId: string;
    title: string;
    summary: string;
    body: string;
    updatedAt: string;
    change?: HelpArticleDoc['change'];
  }[];
  popularArticleIds: string[];
}

export async function extractHelpCenterSeed(source: string): Promise<void> {
  const base = process.env.INIT_CWD ?? process.cwd();
  const kelly = (await import(pathToFileURL(resolve(base, source)).href)) as KellyData;
  const data = {
    categories: kelly.helpServices.map(({ id, slug, name, description, group }, order) => ({
      _id: id,
      slug,
      name,
      description,
      group,
      order,
    })),
    articles: kelly.articles.map((article, order) => {
      const rank = kelly.popularArticleIds.indexOf(article.id);
      return {
        _id: article.id,
        slug: article.slug,
        categoryId: article.serviceId,
        title: article.title,
        summary: article.summary,
        body: article.body,
        order,
        popularRank: rank === -1 ? null : rank + 1,
        updatedAt: article.updatedAt,
        change: article.change ?? null,
      };
    }),
  };
  await writeFile(
    resolve(process.cwd(), 'src/seed/help-center.data.ts'),
    `export const helpCenterSeed = ${JSON.stringify(data, null, 2)} as const;\n`,
  );
}

export async function seedHelpCenter(db: Db): Promise<{ categories: number; articles: number }> {
  const categories: HelpCategoryDoc[] = helpCenterSeed.categories.map((category) => ({
    ...category,
  }));
  const articles: HelpArticleDoc[] = helpCenterSeed.articles.map((article) => ({
    ...article,
    status: 'PUBLISHED',
    updatedAt: new Date(article.updatedAt),
    change: article.change ? { ...article.change } : null,
  }));
  await db.collection<HelpCategoryDoc>(HELP_CATEGORIES).bulkWrite(
    categories.map((doc) => ({
      replaceOne: { filter: { _id: doc._id }, replacement: doc, upsert: true },
    })),
  );
  await db.collection<HelpArticleDoc>(HELP_ARTICLES).bulkWrite(
    articles.map((doc) => ({
      replaceOne: { filter: { _id: doc._id }, replacement: doc, upsert: true },
    })),
  );
  return { categories: categories.length, articles: articles.length };
}
