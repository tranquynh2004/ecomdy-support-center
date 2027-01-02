import { createCore, type Principal } from '@ecomdy/core';
import { createMongo, migrations, runMigrations, seedStaffUsers } from '@ecomdy/database';
import { createKeys, createRedis } from '@ecomdy/redis';
import { createHash } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';

const redisUrl = process.env.REDIS_URL;
const mongoUri = process.env.MONGODB_URI;

describe.skipIf(!redisUrl || !mongoUri)('activity and weekly counts', () => {
  const cleanups: (() => Promise<unknown>)[] = [];
  afterAll(async () => {
    for (const cleanup of cleanups) await cleanup();
  });

  it('records a solve and counts the same requests everywhere', async () => {
    const mongo = await createMongo({
      uri: mongoUri!,
      dbName: `t_activity_${Date.now()}`,
      appName: 'activity-test',
    });
    const redis = createRedis(redisUrl!, { connectionName: 'activity-test' });
    cleanups.push(
      () => redis.quit(),
      async () => {
        await mongo.db.dropDatabase();
        await mongo.close();
      },
    );
    await runMigrations(mongo.db, migrations);
    await seedStaffUsers(mongo.db);
    const { conversations } = createCore({
      mongo: mongo.client,
      db: mongo.db,
      redis,
      keys: createKeys('test'),
      now: () => new Date(),
    });
    const user = (await mongo.db
      .collection('staff_users')
      .findOne({ email: 'admin@ecomdy.local' }))!;
    const admin: Principal = {
      type: 'STAFF',
      agentId: user._id.toString(),
      side: 'ECOMDY',
      role: 'ADMIN',
      partnerId: null,
    };
    const token = (value: string) => createHash('sha256').update(value).digest('hex');
    const first = await conversations.startCustomer(token('one'), 'First question', null, false);
    await conversations.startCustomer(token('two'), 'Second question', 'Answer', false);
    await conversations.mutate(admin, first.id, undefined, {
      type: 'REPLY',
      text: 'Done.',
      solve: true,
    });

    const activity = await conversations.listActivity(admin, 10);
    expect(activity.map((item) => item.type)).toEqual(['solved', 'new_request']);

    const week = await conversations.commonIssues(admin, 'week');
    expect(week.createdAt).toHaveLength(2);
    expect(week.issues.reduce((sum, issue) => sum + issue.requests, 0)).toBe(2);
  });
});
