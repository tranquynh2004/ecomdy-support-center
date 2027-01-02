import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { agentRoleSchema, agentSideSchema } from '@ecomdy/contracts';
import type { StaffIdentity } from '@ecomdy/contracts';
import type { Keys } from '@ecomdy/redis';
import { STAFF_USERS, type StaffUserDoc } from '@ecomdy/database';
import type { Redis } from 'ioredis';
import { ObjectId, type Db } from 'mongodb';
import { DomainError } from '../../shared/errors';
import type { Principal } from '../../shared/scope';
import type { AuditService } from '../audit';

const CHALLENGE_TTL_SECONDS = 5 * 60;
const MAX_FAILED_OTP_ATTEMPTS = 5;
const RESEND_COOLDOWN_SECONDS = 60;
const SESSION_IDLE_TTL_SECONDS = 30 * 60;
const SESSION_ABSOLUTE_TTL_SECONDS = 12 * 60 * 60;

type StaffPrincipal = Extract<Principal, { type: 'STAFF' }>;

interface StoredSessionRecord {
  status: 'PENDING_AUDIT' | 'ACTIVE';
  principal: StaffPrincipal;
  createdAt: string;
  absoluteExpiresAt: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseStaffPrincipal(value: unknown): StaffPrincipal | null {
  if (!isRecord(value) || value.type !== 'STAFF') return null;
  const { agentId, side, role, partnerId } = value;
  const parsedSide = agentSideSchema.safeParse(side);
  const parsedRole = agentRoleSchema.safeParse(role);
  if (
    typeof agentId !== 'string' ||
    !/^[a-f0-9]{24}$/.test(agentId) ||
    !parsedSide.success ||
    !parsedRole.success ||
    (partnerId !== null && (typeof partnerId !== 'string' || !/^[a-f0-9]{24}$/.test(partnerId)))
  )
    return null;
  return { type: 'STAFF', agentId, side: parsedSide.data, role: parsedRole.data, partnerId };
}

function parseStoredSessionRecord(value: unknown): StoredSessionRecord | null {
  if (!isRecord(value)) return null;
  const { status, principal, createdAt, absoluteExpiresAt } = value;
  if (
    (status !== 'PENDING_AUDIT' && status !== 'ACTIVE') ||
    typeof createdAt !== 'string' ||
    Number.isNaN(Date.parse(createdAt)) ||
    new Date(createdAt).toISOString() !== createdAt ||
    typeof absoluteExpiresAt !== 'number' ||
    !Number.isSafeInteger(absoluteExpiresAt) ||
    absoluteExpiresAt <= 0
  )
    return null;
  const parsedPrincipal = parseStaffPrincipal(principal);
  if (!parsedPrincipal) return null;
  return { status, principal: parsedPrincipal, createdAt, absoluteExpiresAt };
}

const createChallengeScript = `
if redis.call('EXISTS', KEYS[1]) == 1 then
  return 0
end
redis.call('HSET', KEYS[1], 'userId', ARGV[1], 'codeHash', ARGV[3], 'attempts', 0)
redis.call('EXPIRE', KEYS[1], ARGV[2])
return 1
`;

const verifyChallengeScript = `
if redis.call('EXISTS', KEYS[1]) == 0 then
  return -1
end
if ARGV[1] ~= '1' then
  local attempts = redis.call('HINCRBY', KEYS[1], 'attempts', 1)
  if attempts >= tonumber(ARGV[4]) then
    redis.call('DEL', KEYS[1])
    return -2
  end
  return 0
end
local challengeUserId = redis.call('HGET', KEYS[1], 'userId')
if not challengeUserId or challengeUserId == '' or ARGV[2] == '' or challengeUserId ~= ARGV[2] then
  redis.call('DEL', KEYS[1])
  return 0
end
local stored = redis.call('SET', KEYS[2], ARGV[3], 'EX', ARGV[5], 'NX')
if not stored then
  return -3
end
redis.call('SADD', KEYS[3], KEYS[2])
redis.call('EXPIRE', KEYS[3], ARGV[6])
redis.call('DEL', KEYS[1])
return 1
`;

const activateSessionScript = `
local value = redis.call('GET', KEYS[1])
if not value then
  return 0
end
local ttl = redis.call('TTL', KEYS[1])
if ttl <= 0 then
  redis.call('DEL', KEYS[1])
  return 0
end
local session = cjson.decode(value)
if session.status ~= 'PENDING_AUDIT' then
  return 0
end
session.status = 'ACTIVE'
redis.call('SET', KEYS[1], cjson.encode(session), 'EX', ttl)
return 1
`;

const readSessionScript = `
local value = redis.call('GET', KEYS[1])
if not value then
  return false
end
local session = cjson.decode(value)
if session.status ~= 'ACTIVE' then
  return false
end
local absoluteExpiry = tonumber(session.absoluteExpiresAt)
local remaining = math.floor((absoluteExpiry - tonumber(ARGV[1])) / 1000)
if remaining <= 0 then
  redis.call('DEL', KEYS[1])
  return false
end
local idleTtl = math.min(tonumber(ARGV[2]), remaining)
redis.call('EXPIRE', KEYS[1], idleTtl)
return value
`;

const revokeSessionScript = `
redis.call('DEL', KEYS[1])
redis.call('SREM', KEYS[2], KEYS[1])
return 1
`;

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function codeHash(challengeId: string, code: string): string {
  return sha256(`${challengeId}:${code}`);
}

function principalFor(user: StaffUserDoc): StaffPrincipal {
  return {
    type: 'STAFF',
    agentId: user._id.toHexString(),
    side: user.side,
    role: user.role,
    partnerId: user.partnerId?.toHexString() ?? null,
  };
}

function identityFor(user: StaffUserDoc): StaffIdentity {
  return {
    id: user._id.toHexString(),
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    side: user.side,
    partnerId: user.partnerId?.toHexString() ?? null,
  };
}

function serializeSessionRecord(value: StoredSessionRecord): string {
  const serialized = JSON.stringify(value);
  if (serialized === undefined) throw new Error('Could not serialize staff session.');
  return serialized;
}

function integerResult(value: unknown): number {
  if (typeof value === 'number') return value;
  if (typeof value === 'string' && /^-?\d+$/.test(value)) return Number(value);
  throw new DomainError('UPSTREAM_UNAVAILABLE', 'Authentication is temporarily unavailable.');
}

export function createIdentityAuthService(deps: {
  db: Db;
  redis: Redis;
  keys: Keys;
  now: () => Date;
  audit: AuditService;
}) {
  const users = deps.db.collection<StaffUserDoc>(STAFF_USERS);

  function challengeKey(challengeId: string): string {
    return deps.keys.session(sha256(`email-otp:${challengeId}`));
  }

  function sessionKey(sessionToken: string): string {
    return deps.keys.session(sha256(`staff-session:${sessionToken}`));
  }

  async function sessionValue(token: string): Promise<StoredSessionRecord | null> {
    if (!/^[a-f0-9]{64}$/.test(token)) return null;
    const key = sessionKey(token);
    const value = await deps.redis.eval(
      readSessionScript,
      1,
      key,
      String(deps.now().getTime()),
      String(SESSION_IDLE_TTL_SECONDS),
    );
    if (typeof value !== 'string') return null;
    const parsed = parseStoredSessionRecord(JSON.parse(value) as unknown);
    if (!parsed) throw new Error('Stored staff session is invalid.');
    return parsed;
  }

  return {
    async requestOtp(
      email: string,
      fixedCode?: string,
    ): Promise<{ challengeId: string; code: string | null }> {
      if (!fixedCode) {
        const allowed = await deps.redis.set(
          deps.keys.session(sha256(`email-otp-cooldown:${email}`)),
          '1',
          'EX',
          RESEND_COOLDOWN_SECONDS,
          'NX',
        );
        if (!allowed)
          throw new DomainError('RATE_LIMITED', 'Wait a minute before asking for another code.');
      }
      const user = await users.findOne({ email, isActive: true });
      const challengeId = randomBytes(32).toString('hex');
      const code = fixedCode ?? String(randomInt(0, 1_000_000)).padStart(6, '0');
      const result = await deps.redis.eval(
        createChallengeScript,
        1,
        challengeKey(challengeId),
        user?._id.toHexString() ?? '',
        String(CHALLENGE_TTL_SECONDS),
        codeHash(challengeId, code),
      );
      if (integerResult(result) !== 1)
        throw new DomainError('UPSTREAM_UNAVAILABLE', 'Authentication is temporarily unavailable.');
      return { challengeId, code: user ? code : null };
    },

    async verifyOtp(
      challengeId: string,
      suppliedOtp: string,
      requestId?: string,
    ): Promise<{ sessionToken: string; user: StaffIdentity }> {
      const key = challengeKey(challengeId);
      const expected = Buffer.from((await deps.redis.hget(key, 'codeHash')) ?? '');
      const supplied = Buffer.from(codeHash(challengeId, suppliedOtp));
      const otpMatches = expected.length === supplied.length && timingSafeEqual(expected, supplied);
      const storedUserId = otpMatches ? await deps.redis.hget(key, 'userId') : null;
      const user =
        storedUserId && /^[a-f0-9]{24}$/.test(storedUserId)
          ? await users.findOne({ _id: new ObjectId(storedUserId), isActive: true })
          : null;
      const userId = user?._id.toHexString() ?? '';
      const sessionToken = user ? randomBytes(32).toString('hex') : '';
      const sessionIdHash = sessionToken ? sha256(sessionToken) : '';
      const sessionRedisKey = sessionToken ? sessionKey(sessionToken) : deps.keys.session('unused');
      const principal = user ? principalFor(user) : null;
      const absoluteExpiresAt = deps.now().getTime() + SESSION_ABSOLUTE_TTL_SECONDS * 1000;
      const sessionRecord =
        principal === null
          ? ''
          : serializeSessionRecord({
              status: 'PENDING_AUDIT',
              principal,
              createdAt: deps.now().toISOString(),
              absoluteExpiresAt,
            });
      const result = integerResult(
        await deps.redis.eval(
          verifyChallengeScript,
          3,
          key,
          sessionRedisKey,
          user
            ? deps.keys.agentSessions(user._id.toHexString())
            : deps.keys.agentSessions('unused'),
          otpMatches ? '1' : '0',
          userId,
          sessionRecord,
          String(MAX_FAILED_OTP_ATTEMPTS),
          String(SESSION_IDLE_TTL_SECONDS),
          String(SESSION_ABSOLUTE_TTL_SECONDS),
        ),
      );
      if (result === -1)
        throw new DomainError('CHALLENGE_EXPIRED', 'The code is invalid or has expired.');
      if (result === 0 || result === -2)
        throw new DomainError('UNAUTHENTICATED', 'The code is invalid or has expired.');
      if (result !== 1 || user === null)
        throw new DomainError('UPSTREAM_UNAVAILABLE', 'Authentication is temporarily unavailable.');

      try {
        await deps.audit.record({
          actor: { type: 'STAFF', id: user._id.toHexString() },
          action: 'auth.login',
          entity: { type: 'staff_session', id: sessionIdHash },
          ...(requestId ? { requestId } : {}),
        });
      } catch (error) {
        await deps.redis.eval(
          revokeSessionScript,
          2,
          sessionRedisKey,
          deps.keys.agentSessions(user._id.toHexString()),
        );
        throw error;
      }

      const activated = integerResult(
        await deps.redis.eval(activateSessionScript, 1, sessionRedisKey),
      );
      if (activated !== 1) {
        await deps.redis.eval(
          revokeSessionScript,
          2,
          sessionRedisKey,
          deps.keys.agentSessions(user._id.toHexString()),
        );
        throw new DomainError('UPSTREAM_UNAVAILABLE', 'Authentication is temporarily unavailable.');
      }
      await users.updateOne({ _id: user._id }, { $set: { lastSignInAt: deps.now() } });
      return { sessionToken, user: identityFor(user) };
    },

    async resolveSession(sessionToken: string): Promise<Principal | null> {
      const value = await sessionValue(sessionToken);
      return value?.status === 'ACTIVE' ? value.principal : null;
    },

    async me(principal: Principal): Promise<StaffIdentity> {
      if (principal.type !== 'STAFF') throw new DomainError('UNAUTHENTICATED', 'Sign in required.');
      const user = await users.findOne({
        _id: new ObjectId(principal.agentId),
        isActive: true,
      });
      if (!user) throw new DomainError('UNAUTHENTICATED', 'Sign in required.');
      return identityFor(user);
    },

    async logout(sessionToken: string | null, requestId?: string): Promise<void> {
      if (!sessionToken || !/^[a-f0-9]{64}$/.test(sessionToken)) return;
      const key = sessionKey(sessionToken);
      const value = await sessionValue(sessionToken);
      if (!value) {
        await deps.redis.del(key);
        return;
      }
      const agentIndex = deps.keys.agentSessions(value.principal.agentId);
      await deps.redis.eval(revokeSessionScript, 2, key, agentIndex);
      await deps.audit.record({
        actor: { type: 'STAFF', id: value.principal.agentId },
        action: 'auth.logout',
        entity: { type: 'staff_session', id: sha256(sessionToken) },
        ...(requestId ? { requestId } : {}),
      });
    },
  };
}
