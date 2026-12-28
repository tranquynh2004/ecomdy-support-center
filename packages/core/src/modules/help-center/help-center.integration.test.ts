import {
  createMongo,
  migrations,
  runMigrations,
  seedHelpCenter,
  type MongoConnection,
} from '@ecomdy/database';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHelpCenterService } from './application';
import { createMongoHelpCenterRepository } from './infrastructure';

const uri = process.env.MONGODB_TEST_URI;

describe.skipIf(!uri)('help center mongo repository', () => {
  let connection: MongoConnection;
  let service: ReturnType<typeof createHelpCenterService>;

  beforeAll(async () => {
    connection = await createMongo({
      uri: uri!,
      dbName: `help_core_${process.pid}`,
      appName: 'help-test',
    });
    await runMigrations(connection.db, migrations);
    await seedHelpCenter(connection.db);
    service = createHelpCenterService(createMongoHelpCenterRepository(connection.db));
  });

  afterAll(async () => {
    await connection?.db.dropDatabase();
    await connection?.close();
  });

  it('is idempotent for migrations and seed', async () => {
    expect(await runMigrations(connection.db, migrations)).toEqual([]);
    for (const migration of migrations) await migration.up(connection.db);
    await seedHelpCenter(connection.db);
    expect(await connection.db.collection('articles').countDocuments()).toBe(18);
    expect(await connection.db.collection('categories').countDocuments()).toBe(5);
  });

  it('filters by category and sorts by popularity', async () => {
    const payments = await service.listArticles({
      category: 'top-up-and-payments',
      sort: 'order',
      limit: 100,
    });
    expect(payments.data.length).toBeGreaterThan(0);
    expect(payments.data.every((item) => item.category.slug === 'top-up-and-payments')).toBe(true);
    const popular = await service.listArticles({ sort: 'popular', limit: 100 });
    expect(popular.data.map((item) => item.id)).toEqual([
      'art-1',
      'art-10',
      'art-12',
      'art-9',
      'art-11',
      'art-7',
    ]);
  });

  it('searches with the text index', async () => {
    const found = await service.search({ q: 'invoice', limit: 5 });
    expect(found.data[0]?.slug).toBe('download-an-invoice');
    const synonym = await service.search({ q: 'account suspended', limit: 5 });
    expect(synonym.data.map((item) => item.slug)).toContain('why-was-my-ad-account-blocked');
  });

  it('hides drafts everywhere', async () => {
    await connection.db
      .collection('articles')
      .updateOne({ slug: 'download-an-invoice' }, { $set: { status: 'DRAFT' } });
    await expect(service.getArticle('download-an-invoice')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    const found = await service.search({ q: 'invoice', limit: 50 });
    expect(found.data.map((item) => item.slug)).not.toContain('download-an-invoice');
  });
});
