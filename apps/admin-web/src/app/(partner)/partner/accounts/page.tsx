'use client';

import {
  staffAccountsResponseSchema,
  staffIdentityResponseSchema,
  type StaffIdentity,
} from '@ecomdy/contracts';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { z } from 'zod';
import { apiFetch } from '@/lib/api-client';
import { Accounts } from '@/kelly/admin/pages/Accounts';
import '@/kelly/admin/theme.css';
import s from './partner.module.css';

export default function PartnerAccountsPage() {
  const router = useRouter();
  const [user, setUser] = useState<StaffIdentity | null>(null);
  const [company, setCompany] = useState('');

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const me = await apiFetch('/auth/me', staffIdentityResponseSchema);
        if (me.data.side !== 'PARTNER') return router.replace('/ecomdy/accounts');
        const accounts = await apiFetch('/staff/accounts', staffAccountsResponseSchema);
        if (!live) return;
        setCompany(accounts.data.partners[0]?.name ?? 'Partner');
        setUser(me.data);
      } catch {
        router.replace('/login');
      }
    })();
    return () => {
      live = false;
    };
  }, [router]);

  async function signOut() {
    await apiFetch('/auth/logout', z.null(), { method: 'POST', json: {} });
    window.location.assign('/login');
  }

  if (!user) return <p role="status">Checking your session…</p>;
  return (
    <div className={`admin-theme ${s.shell}`}>
      <aside className={s.sidebar}>
        <div className={s.brand}>
          <span>{company.charAt(0)}</span>
          {company}
        </div>
        <p>Team</p>
        <a href="/partner/accounts" aria-current="page">
          Accounts
        </a>
      </aside>
      <div className={s.main}>
        <header className={s.topbar}>
          <span className={s.who}>
            <strong>{user.displayName}</strong>
            <small>{company}</small>
          </span>
          <button type="button" onClick={() => void signOut()}>
            Sign out
          </button>
        </header>
        <Accounts basePath="/partner" />
      </div>
    </div>
  );
}
