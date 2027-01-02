import { createCore, type Principal } from '@ecomdy/core';
import { createMongo, migrations, runMigrations, seedStaffUsers } from '@ecomdy/database';
import { createHash } from 'node:crypto';
import { createKeys, createRedis } from '@ecomdy/redis';
import { afterAll, describe, expect, it } from 'vitest';

const redisUrl = process.env.REDIS_URL;
const mongoUri = process.env.MONGODB_URI;

describe.skipIf(!redisUrl || !mongoUri)('staff accounts (needs MongoDB and Redis)', () => {
  const cleanups: (() => Promise<unknown>)[] = [];
  afterAll(async () => {
    for (const cleanup of cleanups) await cleanup();
  });

  it('enforces the roles table: admin and partner team leader only, within their scope', async () => {
    const mongo = await createMongo({
      uri: mongoUri!,
      dbName: `t_accounts_${Date.now()}`,
      appName: 'accounts-test',
    });
    const redis = createRedis(redisUrl!, { connectionName: 'accounts-test' });
    cleanups.push(
      () => redis.quit(),
      async () => {
        await mongo.db.dropDatabase();
        await mongo.close();
      },
    );
    await runMigrations(mongo.db, migrations);
    const { identity } = createCore({
      mongo: mongo.client,
      db: mongo.db,
      redis,
      keys: createKeys('test'),
      now: () => new Date(),
    });
    const users = mongo.db.collection('staff_users');
    await seedStaffUsers(mongo.db);
    const principalOf = async (email: string): Promise<Principal> => {
      const user = (await users.findOne({ email }))!;
      return {
        type: 'STAFF',
        agentId: user._id.toString(),
        side: user.side,
        role: user.role,
        partnerId: user.partnerId?.toString() ?? null,
      };
    };
    const admin = await principalOf('admin@ecomdy.local');
    const input = {
      email: 'hoa@brightway.example',
      displayName: 'Hoa',
      side: 'PARTNER' as const,
      role: 'AGENT' as const,
      partnerName: 'Brightway Ads',
    };

    await expect(
      identity.accounts.list(await principalOf('agent@ecomdy.local')),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    const hoa = await identity.accounts.create(admin, input);
    expect(hoa).toMatchObject({ status: 'INVITED', role: 'ADMIN', isTeamLeader: true });
    await expect(identity.accounts.create(admin, input)).rejects.toMatchObject({
      code: 'CONFLICT',
    });
    const other = await identity.accounts.create(admin, {
      ...input,
      email: 'tuan@nova.example',
      partnerName: 'Nova Growth',
    });

    const signIn = async (email: string) => {
      await redis.del(
        createKeys('test').session(
          createHash('sha256').update(`email-otp-cooldown:${email}`).digest('hex'),
        ),
      );
      const challenge = await identity.auth.requestOtp(email);
      return identity.auth.verifyOtp(challenge.challengeId, challenge.code!);
    };
    const hoaSession = await signIn('hoa@brightway.example');
    const leader = await principalOf('hoa@brightway.example');
    const mai = await identity.accounts.create(leader, {
      email: 'mai@brightway.example',
      displayName: 'Mai',
      side: 'ECOMDY',
      role: 'ADMIN',
    });
    expect(mai).toMatchObject({ side: 'PARTNER', role: 'AGENT', isTeamLeader: false });
    const view = await identity.accounts.list(leader);
    expect(view.accounts.map((a) => a.displayName)).toEqual(['Hoa', 'Mai']);
    await expect(
      identity.accounts.update(leader, other.id, { locked: true }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(
      identity.accounts.update(leader, mai.id, { isTeamLeader: true }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });

    const maiSession = await signIn('mai@brightway.example');
    await identity.accounts.update(admin, mai.id, { locked: true });
    expect(await identity.auth.resolveSession(maiSession.sessionToken)).toBeNull();
    await identity.accounts.update(leader, mai.id, { locked: false });
    await identity.accounts.update(leader, mai.id, { isTeamLeader: true });
    expect(await identity.auth.resolveSession(hoaSession.sessionToken)).toBeNull();
    await expect(identity.accounts.list(leader)).rejects.toMatchObject({ code: 'FORBIDDEN' });

    await identity.accounts.update(admin, hoa.id, { removed: true });
    const after = await identity.accounts.list(admin);
    expect(after.accounts.some((a) => a.id === hoa.id)).toBe(false);
    expect(after.history[0]).toMatchObject({ action: 'REMOVED', targetName: 'Hoa' });
  });
});
