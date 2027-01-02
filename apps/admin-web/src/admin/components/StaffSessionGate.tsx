'use client';

import { staffIdentityResponseSchema, type StaffIdentity } from '@ecomdy/contracts';
import { Button as KellyButton } from '@/kelly/shared/components/Button';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { z } from 'zod';
import { ApiError, apiFetch } from '@/lib/api-client';
import { EcomdyLayout } from '@/kelly/admin/layout/EcomdyLayout';
import { clearAuthenticatedSession, setAuthenticatedSession } from '@/kelly/admin/lib/session';
import { OutletProvider } from '@/kelly/router';

const noContentSchema = z.null();

type SessionState =
  | { status: 'loading' }
  | { status: 'ready'; user: StaffIdentity }
  | { status: 'error'; message: string };

export function StaffSessionGate({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<SessionState>({ status: 'loading' });
  const [logoutPending, setLogoutPending] = useState(false);
  const [logoutError, setLogoutError] = useState('');

  useEffect(() => {
    let active = true;
    void apiFetch('/auth/me', staffIdentityResponseSchema).then(
      (response) => {
        if (!active) return;
        if (response.data.side !== 'ECOMDY') {
          if (response.data.role === 'ADMIN') {
            router.replace('/partner/accounts');
            return;
          }
          clearAuthenticatedSession();
          setState({ status: 'error', message: 'This account cannot access the Ecomdy admin.' });
          return;
        }
        setAuthenticatedSession(response.data);
        setState({ status: 'ready', user: response.data });
      },
      (reason: unknown) => {
        if (reason instanceof ApiError && reason.status === 401) {
          clearAuthenticatedSession();
          router.replace('/login');
          return;
        }
        if (active) {
          setState({
            status: 'error',
            message:
              reason instanceof ApiError
                ? reason.message
                : 'Could not verify the session. Try again.',
          });
        }
      },
    );
    return () => {
      active = false;
    };
  }, [attempt, router]);

  const retry = useCallback(() => {
    setState({ status: 'loading' });
    setAttempt((value) => value + 1);
  }, []);

  const logout = useCallback(async () => {
    setLogoutPending(true);
    setLogoutError('');
    try {
      await apiFetch('/auth/logout', noContentSchema, { method: 'POST', json: {} });
      clearAuthenticatedSession();
      router.replace('/login');
      router.refresh();
    } catch (reason) {
      setLogoutError(
        reason instanceof ApiError ? reason.message : 'Sign-out could not be completed. Try again.',
      );
    } finally {
      setLogoutPending(false);
    }
  }, [router]);

  if (state.status === 'loading') return <p role="status">Checking your session…</p>;
  if (state.status === 'error')
    return (
      <div role="alert">
        <p>{state.message}</p>
        <KellyButton type="button" onClick={retry}>
          Retry
        </KellyButton>
      </div>
    );

  return (
    <OutletProvider element={children}>
      <EcomdyLayout
        onSignOut={() => void logout()}
        logoutPending={logoutPending}
        logoutError={logoutError}
      />
    </OutletProvider>
  );
}
