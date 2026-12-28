/**
 * The ONLY place Redis keys are built (CLAUDE.md section 6). Format: ecomdy:<env>:<domain>:<kind>:<id>.
 * Add a builder here (with a TTL decision in the PR) before using a new key anywhere.
 */
export type KeyEnv = 'local' | 'test' | 'staging' | 'production';

export interface Keys {
  session(sessionIdHash: string): string;
  agentSessions(agentId: string): string;
  loginRateLimit(ipHash: string): string;
  chatRateLimit(ipHash: string): string;
  httpRateLimit(bucket: string, ipHash: string): string;
  httpIdempotency(scope: string, key: string): string;
  webhookIdempotency(provider: string, eventId: string): string;
  lock(resource: string, id: string): string;
  conversationChannel(conversationId: string): string;
  inboxChannel(scopeKey: string): string;
  bullPrefix(): string;
  workerHeartbeat(instanceId: string): string;
}

const SAFE = /^[A-Za-z0-9_.:@-]{1,200}$/;

function part(value: string): string {
  if (!SAFE.test(value)) throw new Error('Unsafe Redis key part.');
  return value;
}

export function createKeys(env: KeyEnv): Keys {
  const root = `ecomdy:${env}`;
  const key = (domain: string, kind: string, id: string) => `${root}:${domain}:${kind}:${part(id)}`;
  return {
    session: (hash) => key('auth', 'session', hash),
    agentSessions: (agentId) => key('auth', 'agent-sessions', agentId),
    loginRateLimit: (ipHash) => key('auth', 'rl', `login:${ipHash}`),
    chatRateLimit: (ipHash) => key('chat', 'rl', ipHash),
    httpRateLimit: (bucket, ipHash) => key('http', 'rl', `${part(bucket)}:${part(ipHash)}`),
    httpIdempotency: (scope, k) => key('idem', 'http', `${part(scope)}:${part(k)}`),
    webhookIdempotency: (provider, eventId) =>
      key('idem', 'webhook', `${part(provider)}:${part(eventId)}`),
    lock: (resource, id) => key('lock', part(resource), id),
    conversationChannel: (id) => key('pubsub', 'conversation', id),
    inboxChannel: (scopeKey) => key('pubsub', 'inbox', scopeKey),
    bullPrefix: () => `${root}:bull`,
    workerHeartbeat: (instanceId) => key('worker', 'heartbeat', instanceId),
  };
}
