'use client';

import { useSyncExternalStore } from 'react';
import type { StaffIdentity } from '@ecomdy/contracts';
import { setMe } from './me';

export type Role = 'admin' | 'agent';

export interface Session {
  side: 'ecomdy';
  agentId: string;
  firstName: string;
  role: Role;
  email: string;
}

export const SIGN_IN_PATH = '/login';
export const ECOMDY_HOME_PATH = '/ecomdy';
export const ECOMDY_OVERVIEW_PATH = '/ecomdy/overview';

let session: Session | null = null;
const listeners = new Set<() => void>();

function emitChange() {
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setAuthenticatedSession(identity: StaffIdentity): Session {
  if (identity.side !== 'ECOMDY') {
    throw new Error('Kelly admin UI requires an Ecomdy staff identity.');
  }

  const agentId = identity.id;
  const next: Session = {
    side: 'ecomdy',
    agentId,
    firstName:
      identity.email.toLowerCase() === 'admin@ecomdy.local'
        ? 'Linh'
        : (identity.displayName.split(' ')[0] ?? identity.displayName),
    role: identity.role === 'ADMIN' ? 'admin' : 'agent',
    email: identity.email,
  };
  session = next;
  setMe({ side: 'ecomdy', agentId });
  emitChange();
  return next;
}

export function clearAuthenticatedSession() {
  session = null;
  setMe({ side: 'ecomdy', agentId: 'a-linh' });
  emitChange();
}

export function getSession() {
  return session;
}

export function useSession() {
  return useSyncExternalStore(
    subscribe,
    () => session,
    () => null,
  );
}
