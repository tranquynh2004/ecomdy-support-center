'use client';

import { useState, type ChangeEvent, type FormEvent } from 'react';
import { lookupCustomerAppeal } from './chat-api';
import type { AppealDraft, ChatEngine, PickedFile, SentAppeal } from './engine';
import s from './AppealParts.module.css';

const MAX_FILE_BYTES = 2_000_000;
const MAX_FILES = 3;
const ALLOWED_TYPES = new Set(['application/pdf', 'image/jpeg', 'image/png']);

export function AppealCard({ appeal }: { appeal: SentAppeal }) {
  const status =
    appeal.status === 'UNBLOCKED'
      ? 'unblocked'
      : appeal.status === 'KEPT_BLOCKED'
        ? 'kept_blocked'
        : 'sent';
  const title =
    status === 'unblocked'
      ? 'Account unblocked'
      : status === 'kept_blocked'
        ? 'Account stays blocked'
        : 'Appeal sent';
  return (
    <section className={s.card} aria-live="polite">
      <header className={s.cardHead} data-status={status}>
        <div>
          <h3 className={s.cardTitle}>{title}</h3>
          <p className={s.cardSub}>Account {appeal.accountId}</p>
        </div>
      </header>
      {appeal.decisionReason && (
        <div className={s.sent}>
          <p className={s.cardReason}>{appeal.decisionReason}</p>
        </div>
      )}
    </section>
  );
}

export function AppealForm({
  engine,
  itemId,
  accountId: initialAccountId,
}: {
  engine: ChatEngine;
  itemId: number;
  accountId: string;
}) {
  const [accountId, setAccountId] = useState(initialAccountId);
  const [reason, setReason] = useState('');
  const [email, setEmail] = useState('');
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (!accountId.trim() || !reason.trim()) {
      setError('Enter your account ID and explain why you are appealing.');
      return;
    }
    if (files.some((file) => file.error)) {
      setError('Remove files with errors before submitting.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const lookup = await lookupCustomerAppeal(accountId.trim());
      if (lookup !== 'ok') {
        setError(
          lookup === 'already_appealed'
            ? 'An appeal for this account is already being reviewed.'
            : 'We could not find an appealable account block.',
        );
        return;
      }
      const result = await engine.sendAppeal(itemId, {
        accountId: accountId.trim(),
        reason: reason.trim(),
        email: email.trim(),
        files,
      });
      if (!result.ok) setError(result.error);
    } catch {
      setError('We could not submit your appeal. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  function pickFiles(next: PickedFile[]) {
    const available = Math.max(0, MAX_FILES - files.length);
    const accepted = next.slice(0, available).map((picked) => {
      const file = picked.file;
      const message =
        !ALLOWED_TYPES.has(file.type)
          ? 'Use a PDF, JPG, or PNG file.'
          : file.size > MAX_FILE_BYTES
            ? 'Each file must be 2 MB or smaller.'
            : null;
      return { ...picked, error: message };
    });
    setFiles((current) => [...current, ...accepted]);
  }

  return (
    <form className={s.form} data-appeal-form onSubmit={(event) => void submit(event)} noValidate>
      <label className={s.field}>
        <span className={s.label}>Account ID</span>
        <input
          className={`${s.text} ${error && !accountId.trim() ? s.invalid : ''}`}
          value={accountId}
          onChange={(event) => setAccountId(event.currentTarget.value)}
          maxLength={100}
          autoComplete="off"
        />
      </label>
      <label className={s.field}>
        <span className={s.label}>Why should we review this block?</span>
        <textarea
          className={`${s.text} ${error && !reason.trim() ? s.invalid : ''}`}
          value={reason}
          onChange={(event) => setReason(event.currentTarget.value)}
          maxLength={4_000}
          required
        />
      </label>
      <label className={s.field}>
        <span className={s.label}>Email for the decision (optional)</span>
        <input
          className={s.text}
          type="email"
          value={email}
          onChange={(event) => setEmail(event.currentTarget.value)}
          maxLength={254}
          autoComplete="email"
        />
      </label>
      <div className={s.field}>
        <span className={s.label}>Proof (optional, up to 3 files)</span>
        <p className={s.note}>PDF, JPG, or PNG; 2 MB maximum per file.</p>
        <FilePicker onPick={pickFiles} disabled={busy || files.length >= MAX_FILES} />
        {files.length > 0 && (
          <FileList
            files={files}
            onRemove={(id) => setFiles((current) => current.filter((file) => file.id !== id))}
          />
        )}
      </div>
      {error && <p className={s.error} role="alert">{error}</p>}
      <div>
        <button className={s.add} type="submit" disabled={busy}>
          {busy ? 'Sending…' : 'Send appeal'}
        </button>
        <button className={s.add} type="button" onClick={() => engine.cancelAppeal(itemId)} disabled={busy}>
          Cancel
        </button>
      </div>
    </form>
  );
}

export function FileList({
  files,
  onRemove,
}: {
  files: PickedFile[];
  onRemove: (id: string) => void;
}) {
  return (
    <ul className={s.files}>
      {files.map((picked) => (
        <li key={picked.id}>
          <div className={`${s.file} ${picked.error ? s.invalid : ''}`}>
            <span className={s.fileName}>{picked.file.name}</span>
            <button
              className={s.fileRemove}
              type="button"
              onClick={() => onRemove(picked.id)}
              aria-label={`Remove ${picked.file.name}`}
            >
              ×
            </button>
          </div>
          {picked.error && <p className={s.error}>{picked.error}</p>}
        </li>
      ))}
    </ul>
  );
}

export function FilePicker({
  onPick,
  disabled = false,
}: {
  onPick: (files: PickedFile[]) => void;
  disabled?: boolean;
}) {
  function onChange(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? []).map((file) => ({
      id: crypto.randomUUID(),
      file,
      error: null,
    }));
    onPick(files);
    event.currentTarget.value = '';
  }
  return (
    <label className={s.add}>
      Add proof
      <input
        type="file"
        accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
        multiple
        disabled={disabled}
        onChange={onChange}
        hidden
      />
    </label>
  );
}
