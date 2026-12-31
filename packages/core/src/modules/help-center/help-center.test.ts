import { describe, expect, it } from 'vitest';
import { createHelpCenterService } from './application';
import { toSearchText, type ArticleRecord, type HelpCenterRepository } from './domain';

const article = (n: number): ArticleRecord => ({
  id: `art-${n}`,
  slug: `article-${n}`,
  categoryId: 'c1',
  title: `Title ${n}`,
  summary: 'Summary',
  updatedAt: new Date('2026-12-01T00:00:00Z'),
  change: null,
});

function fakeRepository(): HelpCenterRepository {
  const all = [article(1), article(2), article(3)];
  return {
    listCategories: async () => [
      { id: 'c1', slug: 'payments', name: 'Payments', description: '', group: 'help' },
      { id: 'c2', slug: 'empty', name: 'Empty', description: '', group: 'help' },
    ],
    countArticlesByCategory: async () => new Map([['c1', 3]]),
    listArticles: async ({ skip, limit }) => all.slice(skip, skip + limit),
    searchArticles: async () => [all[1]!],
    findArticleBySlug: async (slug) => {
      const found = all.find((item) => item.slug === slug);
      return found ? { ...found, body: 'Body' } : null;
    },
    listRelated: async (_categoryId, excludeId, limit) =>
      all.filter((item) => item.id !== excludeId).slice(0, limit),
    submitFeedback: async (slug, _voterHash, helpful) => ({
      articleId: slug,
      helpful,
      recordedAt: new Date('2026-12-01T00:00:00Z'),
    }),
  };
}

const service = createHelpCenterService(fakeRepository());

describe('help center service', () => {
  it('counts articles per category', async () => {
    const categories = await service.listCategories();
    expect(categories.map((item) => item.articleCount)).toEqual([3, 0]);
  });

  it('paginates with an opaque cursor', async () => {
    const first = await service.listArticles({ limit: 2, sort: 'order' });
    expect(first.data.map((item) => item.id)).toEqual(['art-1', 'art-2']);
    expect(first.meta.hasMore).toBe(true);
    const second = await service.listArticles({
      limit: 2,
      sort: 'order',
      cursor: first.meta.nextCursor!,
    });
    expect(second.data.map((item) => item.id)).toEqual(['art-3']);
    expect(second.meta).toEqual({ hasMore: false, nextCursor: null });
  });

  it('rejects a bad cursor and unknown slugs', async () => {
    await expect(
      service.listArticles({ limit: 2, sort: 'order', cursor: 'nope' }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(service.search({ q: 'pay', limit: 5, category: 'missing' })).rejects.toMatchObject(
      { code: 'NOT_FOUND' },
    );
    await expect(service.getArticle('missing')).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('returns detail with related articles', async () => {
    const detail = await service.getArticle('article-1');
    expect(detail.body).toBe('Body');
    expect(detail.related.map((item) => item.id)).toEqual(['art-2', 'art-3']);
  });

  it('returns nothing for a query without words', async () => {
    expect((await service.search({ q: '"-"', limit: 5 })).data).toEqual([]);
  });

  it('normalizes search text', () => {
    expect(toSearchText('My account was suspended')).toBe('my account was blocked');
    expect(toSearchText('"top-up" -card')).toBe('top up card');
    expect(toSearchText('banned products')).toBe('banned products');
  });

  it('records feedback only for a published article slug', async () => {
    await expect(service.submitFeedback('article-1', 'a'.repeat(64), true)).resolves.toEqual({
      articleId: 'article-1',
      helpful: true,
      recordedAt: '2026-12-01T00:00:00.000Z',
    });
    await expect(service.submitFeedback('missing', 'a'.repeat(64), false)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });
});
