'use client';

import {
  staffAccountResponseSchema,
  staffAccountsResponseSchema,
  type StaffAccount,
  type StaffAccountEvent,
  type StaffAccounts,
} from '@ecomdy/contracts';
import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch } from '@/lib/api-client';
import { Button } from '@/kelly/shared/components';
import { Menu, type MenuAt } from '../components/Menu';
import { Modal } from '../components/Modal';
import s from './Accounts.module.css';

type Tab = 'all' | 'ECOMDY' | 'PARTNER';

interface Draft {
  account: StaffAccount | null;
  email: string;
  displayName: string;
  side: StaffAccount['side'];
  role: StaffAccount['role'];
  partnerName: string;
  isTeamLeader: boolean;
}

const statusLabel = { ACTIVE: 'Active', INVITED: 'Invited', LOCKED: 'Turned off' } as const;

const eventText: Record<StaffAccountEvent['action'], (target: string) => string> = {
  CREATED: (t) => `created an account for ${t}`,
  RENAMED: (t) => `renamed ${t}`,
  TURNED_OFF: (t) => `turned off the account of ${t}`,
  TURNED_ON: (t) => `turned on the account of ${t}`,
  REMOVED: (t) => `removed the account of ${t}`,
  MADE_LEADER: (t) => `made team leader: ${t}`,
  UPDATED: (t) => `updated the account of ${t}`,
};

const messageOf = (reason: unknown) =>
  reason instanceof Error ? reason.message : 'Something went wrong. Try again.';

const day = (value: string) =>
  new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

const dayTime = (value: string) =>
  `${day(value)}, ${new Date(value).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;

const toneOf = (name: string) => [...name].reduce((sum, c) => sum + c.charCodeAt(0), 0) % 4;

function Avatar({ name }: { name: string }) {
  return (
    <span className={s.avatar} data-tone={toneOf(name)} aria-hidden="true">
      {name.charAt(0).toUpperCase()}
    </span>
  );
}

function Icon({ path }: { path: string }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={path} />
    </svg>
  );
}

const SHIELD = 'M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6zM9 12l2 2 4-4';
const PENCIL = 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4';
const SEARCH = 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4';

export function Accounts({ basePath = '' }: { basePath?: string }) {
  const [data, setData] = useState<StaffAccounts | null>(null);
  const [tab, setTab] = useState<Tab>('all');
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [removing, setRemoving] = useState<StaffAccount | null>(null);
  const [menu, setMenu] = useState<{ at: MenuAt; account: StaffAccount } | null>(null);
  const [roles, setRoles] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const response = await apiFetch('/staff/accounts', staffAccountsResponseSchema);
      setData(response.data);
    } catch (reason) {
      setError(messageOf(reason));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, basePath]);

  const partnerView = data?.viewer.side === 'PARTNER';
  const accounts = data?.accounts ?? [];
  const me = accounts.find((a) => a.id === data?.viewer.id);
  const companyOf = (account: StaffAccount) =>
    account.side === 'ECOMDY'
      ? 'Ecomdy'
      : (data?.partners.find((p) => p.id === account.partnerId)?.name ?? 'Partner');
  const ownCompany = me ? companyOf(me) : '';

  async function send(path: string, method: 'POST' | 'PATCH', json: unknown) {
    setBusy(true);
    setError('');
    try {
      await apiFetch(path, staffAccountResponseSchema, { method, json });
      const handedOver = partnerView && (json as { isTeamLeader?: boolean }).isTeamLeader === true;
      setDraft(null);
      setConfirming(false);
      setRemoving(null);
      if (handedOver) window.location.assign('/login');
      else await load();
    } catch (reason) {
      setConfirming(false);
      setError(messageOf(reason));
    } finally {
      setBusy(false);
    }
  }

  const makesLeader = Boolean(draft?.account && draft.isTeamLeader && !draft.account.isTeamLeader);
  const replacesMe = Boolean(
    makesLeader && me?.isTeamLeader && draft?.account && companyOf(draft.account) === ownCompany,
  );

  function save(confirmed = false) {
    if (!draft) return;
    const { account, email, displayName, side, role, partnerName, isTeamLeader } = draft;
    if (!account) {
      void send('/staff/accounts', 'POST', {
        email,
        displayName,
        side,
        role,
        ...(side === 'PARTNER' && !partnerView ? { partnerName } : {}),
      });
      return;
    }
    if (replacesMe && !confirmed) {
      setConfirming(true);
      return;
    }
    void send(`/staff/accounts/${account.id}`, 'PATCH', {
      displayName,
      ...(account.side === 'ECOMDY' && role !== account.role ? { role } : {}),
      ...(makesLeader && isTeamLeader ? { isTeamLeader: true } : {}),
    });
  }

  const needle = query.trim().toLowerCase();
  const shown = accounts.filter(
    (a) =>
      (tab === 'all' || a.side === tab) &&
      `${a.displayName} ${a.email} ${companyOf(a)}`.toLowerCase().includes(needle),
  );
  const companies = [...new Set(shown.map(companyOf))].sort((a, b) =>
    a === 'Ecomdy' ? -1 : b === 'Ecomdy' ? 1 : a.localeCompare(b),
  );
  const tabs: { id: Tab; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'ECOMDY', label: 'Ecomdy staff' },
    { id: 'PARTNER', label: 'Partners' },
  ];
  const set = (patch: Partial<Draft>) => setDraft((value) => value && { ...value, ...patch });
  const open = (account: StaffAccount | null) => {
    setError('');
    setDraft({
      account,
      email: account?.email ?? '',
      displayName: account?.displayName ?? '',
      side: account?.side ?? (partnerView ? 'PARTNER' : 'ECOMDY'),
      role: account?.role ?? 'AGENT',
      partnerName: '',
      isTeamLeader: account?.isTeamLeader ?? false,
    });
  };

  const radio = (name: string, checked: boolean, label: string, hint: string, pick: () => void) => (
    <label className={s.choice}>
      <input type="radio" name={name} checked={checked} onChange={pick} />
      <strong>{label}</strong>
      <span className={s.hint}>{hint}</span>
    </label>
  );

  const row = (account: StaffAccount) => {
    const self = account.id === data?.viewer.id;
    return (
      <tr key={account.id}>
        <td>
          <div className={s.person}>
            <Avatar name={account.displayName} />
            <div>
              <strong>
                {account.displayName}
                {self && <span> (you)</span>}
              </strong>
              <small>{account.email}</small>
            </div>
          </div>
        </td>
        <td>
          {account.side === 'PARTNER'
            ? partnerView
              ? 'Staff'
              : 'Partner staff'
            : account.role === 'ADMIN'
              ? 'Admin'
              : 'Agent'}
          {account.isTeamLeader && <span className={s.badge}>Team leader</span>}
        </td>
        <td>
          <span className={s.status} data-status={account.status}>
            {statusLabel[account.status]}
          </span>
        </td>
        <td className={account.lastSignInAt ? undefined : s.never}>
          {account.lastSignInAt ? day(account.lastSignInAt) : 'Never'}
        </td>
        <td>
          <div className={s.actions}>
            <button type="button" className={s.edit} onClick={() => open(account)}>
              <Icon path={PENCIL} />
              Edit
            </button>
            {self ? (
              <span className={s.noMore} />
            ) : (
              <button
                type="button"
                className={s.more}
                aria-label={`More actions for ${account.displayName}`}
                onClick={(event) =>
                  setMenu({
                    account,
                    at: {
                      rect: event.currentTarget.getBoundingClientRect(),
                      button: event.currentTarget,
                    },
                  })
                }
              >
                ⋯
              </button>
            )}
          </div>
        </td>
      </tr>
    );
  };

  return (
    <main className={s.page}>
      <header className={s.header}>
        <div>
          <h1>Accounts</h1>
          <p>
            {partnerView ? `Your team at ${ownCompany}. ` : ''}Only people on this list can sign in.
          </p>
        </div>
        <div className={s.headerActions}>
          <button type="button" className={s.secondary} onClick={() => setRoles(true)}>
            <Icon path={SHIELD} />
            Roles and permissions
          </button>
          <button type="button" className={s.primary} disabled={!data} onClick={() => open(null)}>
            Create account
          </button>
        </div>
      </header>

      {error && !draft && !removing && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}
      {!data && !error && <p role="status">Loading accounts…</p>}

      {data && (
        <>
          <section className={s.card}>
            <div className={s.tools}>
              {!partnerView && (
                <div className={s.tabs} role="tablist">
                  {tabs.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={tab === item.id}
                      className={s.tab}
                      onClick={() => setTab(item.id)}
                    >
                      {item.label}
                      <span className={s.count}>
                        {accounts.filter((a) => item.id === 'all' || a.side === item.id).length}
                      </span>
                    </button>
                  ))}
                </div>
              )}
              <div className={s.search}>
                <Icon path={SEARCH} />
                <input
                  type="search"
                  aria-label="Search accounts"
                  placeholder={partnerView ? 'Search name or email' : 'Search name, email, company'}
                  value={query}
                  onChange={(event) => setQuery(event.currentTarget.value)}
                />
              </div>
            </div>
            <div className={s.tableBox}>
              <table className={s.table}>
                <colgroup>
                  <col style={{ width: '34%' }} />
                  <col style={{ width: '27%' }} />
                  <col style={{ width: '12%' }} />
                  <col style={{ width: '13%' }} />
                  <col style={{ width: '14%' }} />
                </colgroup>
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Role</th>
                    <th>Status</th>
                    <th>Last sign-in</th>
                    <th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {partnerView
                    ? shown.map(row)
                    : companies.map((company) => {
                        const people = shown.filter((a) => companyOf(a) === company);
                        return (
                          <Fragment key={company}>
                            <tr>
                              <td colSpan={5} className={s.group}>
                                <span className={s.square}>{company.charAt(0)}</span>
                                {company}
                                <small>
                                  {people.length} {people.length === 1 ? 'person' : 'people'}
                                </small>
                              </td>
                            </tr>
                            {people.map(row)}
                          </Fragment>
                        );
                      })}
                </tbody>
              </table>
            </div>
          </section>

          <section className={`${s.card} ${s.history}`} aria-labelledby="history-title">
            <h2 id="history-title">Account history</h2>
            {data.history.length === 0 && <p className={s.never}>No changes yet.</p>}
            <ul>
              {data.history.map((event) => {
                const actor =
                  partnerView && event.actorSide === 'ECOMDY' ? 'Support Center' : event.actorName;
                const target = partnerView
                  ? event.targetName
                  : event.company === 'Ecomdy'
                    ? event.targetName
                    : `${event.targetName} (${event.company})`;
                return (
                  <li key={event.id}>
                    <Avatar name={actor} />
                    <span>
                      {actor} {eventText[event.action](target)}{' '}
                      <time dateTime={event.at}>· {dayTime(event.at)}</time>
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        </>
      )}

      {menu && (
        <Menu
          at={menu.at}
          label={`Actions for ${menu.account.displayName}`}
          onClose={() => setMenu(null)}
          items={[
            {
              id: 'toggle',
              label: menu.account.status === 'LOCKED' ? 'Turn on account' : 'Turn off account',
              onPick: () =>
                void send(`/staff/accounts/${menu.account.id}`, 'PATCH', {
                  locked: menu.account.status !== 'LOCKED',
                }),
            },
            { id: 'remove', label: 'Remove account', onPick: () => setRemoving(menu.account) },
          ]}
        />
      )}

      <Modal
        open={draft !== null}
        title={draft?.account ? `Edit ${draft.account.displayName}` : 'Create account'}
        onClose={() => setDraft(null)}
        actions={
          <>
            <Button variant="secondary" onClick={() => setDraft(null)}>
              Cancel
            </Button>
            <Button disabled={busy} onClick={() => save()}>
              {draft?.account ? 'Save' : 'Create account'}
            </Button>
          </>
        }
      >
        {draft && (
          <div className={s.form}>
            {!draft.account && (
              <p>They sign in with this email and a one-time code. No password needed.</p>
            )}
            {!draft.account && !partnerView && (
              <div className={s.field}>
                <span className={s.caption}>Account type</span>
                {radio(
                  'side',
                  draft.side === 'ECOMDY',
                  'Ecomdy staff',
                  "Ecomdy's customers and escalated requests.",
                  () => set({ side: 'ECOMDY' }),
                )}
                {radio(
                  'side',
                  draft.side === 'PARTNER',
                  'Partner',
                  "Only their own company's requests.",
                  () => set({ side: 'PARTNER' }),
                )}
              </div>
            )}
            {!draft.account && !partnerView && draft.side === 'PARTNER' && (
              <label className={s.field}>
                <span className={s.caption}>Company</span>
                <input
                  list="partner-companies"
                  value={draft.partnerName}
                  onChange={(event) => set({ partnerName: event.currentTarget.value })}
                />
                <datalist id="partner-companies">
                  {data?.partners.map((p) => (
                    <option key={p.id} value={p.name} />
                  ))}
                </datalist>
              </label>
            )}
            <label className={s.field}>
              <span className={s.caption}>Name</span>
              <input
                value={draft.displayName}
                placeholder="e.g. Trang"
                onChange={(event) => set({ displayName: event.currentTarget.value })}
              />
            </label>
            {draft.account ? (
              <p className={s.hint}>{draft.email}. The email can&apos;t be changed.</p>
            ) : (
              <label className={s.field}>
                <span className={s.caption}>Work email</span>
                <input
                  type="email"
                  value={draft.email}
                  placeholder={draft.side === 'ECOMDY' ? 'name@ecomdy.example' : 'name@company.com'}
                  onChange={(event) => set({ email: event.currentTarget.value })}
                />
              </label>
            )}
            {draft.side === 'ECOMDY' && draft.account?.id !== data?.viewer.id && (
              <div className={s.field}>
                <span className={s.caption}>Role</span>
                {radio(
                  'role',
                  draft.role === 'AGENT',
                  'Agent',
                  'Replies to and solves requests.',
                  () => set({ role: 'AGENT' }),
                )}
                {radio(
                  'role',
                  draft.role === 'ADMIN',
                  'Admin',
                  'Also creates accounts and changes settings.',
                  () => set({ role: 'ADMIN' }),
                )}
              </div>
            )}
            {!draft.account && <p className={s.hint}>The type can&apos;t be changed later.</p>}
            {draft.account && (
              <div>
                <label className={s.choice}>
                  <input
                    type="checkbox"
                    checked={draft.isTeamLeader}
                    disabled={draft.account.isTeamLeader}
                    onChange={(event) => set({ isTeamLeader: event.currentTarget.checked })}
                  />
                  <strong>Team leader</strong>
                  <span className={s.hint}>of {companyOf(draft.account)}</span>
                </label>
                <p className={s.hint}>
                  The only person at {companyOf(draft.account)} who can reassign requests
                  {draft.side === 'PARTNER' ? ' and manage its accounts' : ''}.
                  {replacesMe ? ' This replaces you.' : ''}
                </p>
              </div>
            )}
            {error && (
              <p className={s.error} role="alert">
                {error}
              </p>
            )}
          </div>
        )}
      </Modal>

      <Modal
        open={confirming}
        title={`Make ${draft?.account?.displayName ?? ''} the team leader?`}
        onClose={() => setConfirming(false)}
        actions={
          <>
            <Button variant="secondary" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
            <Button disabled={busy} onClick={() => save(true)}>
              Make team leader
            </Button>
          </>
        }
      >
        <p>
          You will no longer{' '}
          {partnerView ? 'manage accounts or reassign requests' : 'reassign requests'}.
        </p>
      </Modal>

      <Modal
        open={removing !== null}
        title={`Remove ${removing?.displayName ?? ''}?`}
        onClose={() => setRemoving(null)}
        actions={
          <>
            <Button variant="secondary" onClick={() => setRemoving(null)}>
              Cancel
            </Button>
            <Button
              disabled={busy}
              onClick={() =>
                removing && void send(`/staff/accounts/${removing.id}`, 'PATCH', { removed: true })
              }
            >
              Remove account
            </Button>
          </>
        }
      >
        <p>They can no longer sign in.</p>
        {error && (
          <p className={s.error} role="alert">
            {error}
          </p>
        )}
      </Modal>

      <RolesDrawer open={roles} partner={partnerView} onClose={() => setRoles(false)} />
    </main>
  );
}

const columns = ['Partner', 'Partner team leader', 'Agent', 'Team leader', 'Admin'];

const permissions: [string, string][] = [
  ['Reply and solve requests', 'ooyyy'],
  ['Escalate to Ecomdy', 'oonnn'],
  ['Reassign a request (with a reason)', 'nonyn'],
  ['Create, turn off and remove accounts', 'nonny'],
  ['Edit names', 'nonny'],
  ['Change roles', 'nnnny'],
  ['Choose team leaders', 'nonny'],
  ['Add a partner company', 'nnnny'],
  ['Change settings', 'nnnny'],
];

const PARTNER_ROWS = 7;

function RolesDrawer({
  open,
  partner,
  onClose,
}: {
  open: boolean;
  partner: boolean;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  const shownColumns = partner ? columns.slice(0, 2) : columns;
  const rows = partner
    ? permissions.slice(0, PARTNER_ROWS).filter(([action]) => action !== 'Change roles')
    : permissions;

  return (
    <dialog
      ref={ref}
      className={s.drawer}
      data-partner={partner}
      aria-labelledby="roles-title"
      onClose={onClose}
    >
      <div className={s.drawerHead}>
        <div>
          <h2 id="roles-title">Roles and permissions</h2>
          <p>What each role can see and do.</p>
        </div>
        <button type="button" className={s.close} aria-label="Close" onClick={onClose}>
          ×
        </button>
      </div>
      <div className={s.matrix}>
        <table>
          <thead>
            <tr>
              <th>Action</th>
              {shownColumns.map((name) => (
                <th key={name}>{name}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(([action, flags]) => (
              <tr key={action}>
                <th scope="row">{action}</th>
                {shownColumns.map((name, i) => (
                  <td key={name} className={flags[i] === 'n' ? s.no : s.yes}>
                    {flags[i] === 'n' ? 'No' : flags[i] === 'o' ? '✓ Own company' : '✓ Yes'}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={s.note}>
        {partner
          ? 'One person is the team leader. They can give the job to another active person here. Ecomdy can change it too.'
          : "Team leader is an extra job, not a role. Ecomdy has one, and so does each partner company. A partner's team leader can give the job to someone else there. Partners only work in their own company."}
      </p>
    </dialog>
  );
}
