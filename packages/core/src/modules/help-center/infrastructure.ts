import {
  HELP_ARTICLES,
  HELP_CATEGORIES,
  type HelpArticleDoc,
  type HelpCategoryDoc,
} from '@ecomdy/database';
import type { Db, Document, Sort } from 'mongodb';
import type { ArticleRecord, HelpCenterRepository } from './domain';

const SORTS: Record<'order' | 'popular' | 'updated', Sort> = {
  order: { order: 1, _id: 1 },
  popular: { popularRank: 1, _id: 1 },
  updated: { updatedAt: -1, _id: 1 },
};

const toRecord = ({ _id, slug, categoryId, title, summary, updatedAt, change }: HelpArticleDoc) =>
  ({ id: _id, slug, categoryId, title, summary, updatedAt, change }) satisfies ArticleRecord;

export function createMongoHelpCenterRepository(db: Db): HelpCenterRepository {
  const categories = db.collection<HelpCategoryDoc>(HELP_CATEGORIES);
  const articles = db.collection<HelpArticleDoc>(HELP_ARTICLES);
  const published = (categoryId?: string): Document => ({
    status: 'PUBLISHED',
    ...(categoryId ? { categoryId } : {}),
  });
  const withoutBody = { body: 0 } as const;

  return {
    async listCategories() {
      const docs = await categories.find().sort({ order: 1 }).toArray();
      return docs.map(({ _id, slug, name, description, group }) => ({
        id: _id,
        slug,
        name,
        description,
        group,
      }));
    },

    async countArticlesByCategory() {
      const rows = await articles
        .aggregate<{ _id: string; count: number }>([
          { $match: published() },
          { $group: { _id: '$categoryId', count: { $sum: 1 } } },
        ])
        .toArray();
      return new Map(rows.map((row) => [row._id, row.count]));
    },

    async listArticles({ categoryId, sort, skip, limit }) {
      const filter = published(categoryId);
      if (sort === 'popular') filter.popularRank = { $type: 'number' };
      const docs = await articles
        .find(filter, { projection: withoutBody })
        .sort(SORTS[sort])
        .skip(skip)
        .limit(limit)
        .toArray();
      return docs.map(toRecord);
    },

    async searchArticles({ categoryId, text, skip, limit }) {
      const docs = await articles
        .find({ ...published(categoryId), $text: { $search: text } }, { projection: withoutBody })
        .sort({ score: { $meta: 'textScore' }, _id: 1 })
        .skip(skip)
        .limit(limit)
        .toArray();
      return docs.map(toRecord);
    },

    async findArticleBySlug(slug) {
      const doc = await articles.findOne({ ...published(), slug });
      return doc ? { ...toRecord(doc), body: doc.body } : null;
    },

    async listRelated(categoryId, excludeId, limit) {
      const docs = await articles
        .find({ ...published(categoryId), _id: { $ne: excludeId } }, { projection: withoutBody })
        .sort(SORTS.order)
        .limit(limit)
        .toArray();
      return docs.map(toRecord);
    },
  };
}
