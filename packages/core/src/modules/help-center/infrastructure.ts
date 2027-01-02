import {
  HELP_ARTICLES,
  HELP_ARTICLE_FEEDBACK,
  HELP_CATEGORIES,
  type HelpArticleDoc,
  type HelpArticleFeedbackDoc,
  type HelpCategoryDoc,
} from '@ecomdy/database';
import type { Db, Document, MongoClient, Sort } from 'mongodb';
import { ObjectId } from 'mongodb';
import { withTransaction } from '../../shared/transaction';
import { DomainError } from '../../shared/errors';
import type { AuditService } from '../audit';
import type { OutboxService } from '../outbox';
import type { ArticleRecord, HelpCenterRepository } from './domain';

const SORTS: Record<'order' | 'popular' | 'updated', Sort> = {
  order: { order: 1, _id: 1 },
  popular: { popularRank: 1, _id: 1 },
  updated: { updatedAt: -1, _id: 1 },
};

const readMinutesOf = (body: string) =>
  Math.max(1, Math.round(body.split(/\s+/).filter(Boolean).length / 200));

const RELEVANCE_RATIO = 0.25;

const toRecord = ({ _id, slug, categoryId, title, summary, updatedAt, change }: HelpArticleDoc) =>
  ({ id: _id, slug, categoryId, title, summary, updatedAt, change }) satisfies ArticleRecord;

export function createMongoHelpCenterRepository(
  db: Db,
  feedbackDeps?: {
    mongo: MongoClient;
    audit: AuditService;
    outbox: OutboxService;
    now: () => Date;
  },
): HelpCenterRepository {
  const categories = db.collection<HelpCategoryDoc>(HELP_CATEGORIES);
  const articles = db.collection<HelpArticleDoc>(HELP_ARTICLES);
  const feedback = db.collection<HelpArticleFeedbackDoc>(HELP_ARTICLE_FEEDBACK);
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
      const docs = await articles.find(filter).sort(SORTS[sort]).skip(skip).limit(limit).toArray();
      return docs.map((doc) => ({ ...toRecord(doc), readMinutes: readMinutesOf(doc.body) }));
    },

    async searchArticles({ categoryId, text, skip, limit }) {
      const docs = await articles
        .aggregate<HelpArticleDoc>([
          { $match: { ...published(categoryId), $text: { $search: text } } },
          { $addFields: { score: { $meta: 'textScore' } } },
          { $setWindowFields: { output: { topScore: { $max: '$score' } } } },
          {
            $match: {
              $expr: { $gte: ['$score', { $multiply: ['$topScore', RELEVANCE_RATIO] }] },
            },
          },
          { $sort: { score: -1, _id: 1 } },
          { $skip: skip },
          { $limit: limit },
          { $project: { body: 0, score: 0, topScore: 0 } },
        ])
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

    async submitFeedback(slug, voterHash, helpful, requestId) {
      if (!/^[a-f0-9]{64}$/.test(voterHash))
        throw new DomainError('UNAUTHENTICATED', 'Guest feedback access is required.');
      if (!feedbackDeps)
        throw new DomainError('INTERNAL_ERROR', 'Feedback storage is unavailable.');
      return withTransaction(feedbackDeps.mongo, async (session) => {
        const article = await articles.findOne(
          { ...published(), slug },
          { session, projection: { _id: 1 } },
        );
        if (!article) throw new DomainError('NOT_FOUND', 'Article not found.');
        const current = await feedback.findOne({ articleId: slug, voterHash }, { session });
        const now = feedbackDeps.now();
        await feedback.updateOne(
          { articleId: slug, voterHash },
          {
            $set: { helpful, updatedAt: now },
            $setOnInsert: { _id: new ObjectId(), articleId: slug, voterHash, createdAt: now },
          },
          { upsert: true, session },
        );
        if (current?.helpful !== helpful) {
          await feedbackDeps.audit.record(
            {
              actor: { type: 'SYSTEM', id: 'PUBLIC_CUSTOMER' },
              action: 'help.article.rated',
              entity: { type: 'help-article', id: slug },
              ...(requestId ? { requestId } : {}),
              metadata: { helpful },
            },
            session,
          );
          await feedbackDeps.outbox.enqueue(session, {
            type: 'help.article.rated',
            payload: { articleId: slug, helpful },
          });
        }
        return { articleId: slug, helpful, recordedAt: now };
      });
    },
  };
}
