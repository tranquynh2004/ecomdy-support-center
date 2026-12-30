import type { CustomerChatDetail, CustomerChatSummary, HelpArticleSummary } from '@ecomdy/contracts';
import { useEffect, useSyncExternalStore } from 'react';
import { searchArticles } from '../../lib/help-api';
import {
  ensureChatSession,
  getCustomerChat,
  handoffCustomerChat,
  listCustomerChats,
  newIdempotencyKey,
  rateCustomerChat,
  resolveCustomerChat,
  sendCustomerMessage,
  submitCustomerAppeal,
  startCustomerChat,
} from './chat-api';
import { ApiError } from '../../lib/api-client';

export type From = 'bot' | 'customer' | 'team';
export interface ArticleRef {
  id: string;
  slug: string;
  title: string;
}
export interface PickedFile {
  id: string;
  file: File;
  error: string | null;
}
export interface AppealDraft {
  accountId: string;
  reason: string;
  email: string;
  files: PickedFile[];
}
export interface SentAppeal {
  id: string;
  accountId: string;
  sentAt: number;
  status: 'SENT' | 'IN_REVIEW' | 'UNBLOCKED' | 'KEPT_BLOCKED';
  decisionReason: string | null;
}
export type AppealSendResult = { ok: true } | { ok: false; error: string };
export type RatingStars = 1 | 2 | 3 | 4 | 5;

export type Step =
  | 'ask'
  | 'thinking'
  | 'answered'
  | 'email'
  | 'checking'
  | 'handed'
  | 'teamReplied'
  | 'solved'
  | 'appealOffer'
  | 'appealForm'
  | 'appealSent'
  | 'appealDecided';

export type Item =
  | {
      kind: 'msg';
      id: number;
      at: number;
      from: From;
      text: string;
      articles?: ArticleRef[];
      files?: string[];
      failed?: boolean;
    }
  | { kind: 'event'; id: number; at: number; tone: 'solved'; text: string }
  | {
      kind: 'rating';
      id: number;
      at: number;
      stars: RatingStars | null;
      comment: string | null;
      done: boolean;
    }
  | { kind: 'waiting'; id: number; at: number; email: string | null }
  | { kind: 'appealForm'; id: number; at: number; accountId: string }
  | { kind: 'appeal'; id: number; at: number; appeal: SentAppeal };

export interface SavedChat {
  id: string;
  title: string;
  updatedAt: number;
  items: Item[];
  step: Step;
  conversationId: string | null;
  unread: boolean;
}

export type SendResult = 'ok' | 'invalid-email' | 'busy';

export interface ChatEngine {
  items: Item[];
  step: Step;
  typing: boolean;
  online: boolean;
  suggestions: string[];
  chatId: string | null;
  history: SavedChat[];
  unread: SavedChat[];
  setViewing: (viewing: boolean) => void;
  send: (text: string, files?: PickedFile[]) => SendResult;
  appeal: SentAppeal | null;
  appealDrafts: Map<string, AppealDraft>;
  startAppeal: () => void;
  cancelAppeal: (itemId: number) => void;
  sendAppeal: (itemId: number, draft: AppealDraft) => Promise<AppealSendResult>;
  askAboutAppeal: () => void;
  start: (start: { question?: string }) => void;
  retry: (itemId: number) => void;
  skipEmail: () => void;
  solved: () => void;
  stillNeedHelp: () => void;
  askSomethingElse: () => void;
  newChat: () => void;
  rate: (itemId: number, stars: RatingStars, comment: string | null, done: boolean) => void;
  teamSolved: () => void;
  openChat: (id: string) => void;
  deleteChat: (id: string) => void;
  clearHistory: () => void;
}

interface Snapshot {
  items: Item[];
  typing: boolean;
  step: Step;
  chatId: string | null;
  history: SavedChat[];
  online: boolean;
}

const initialSnapshot: Snapshot = {
  items: [],
  typing: false,
  step: 'ask',
  chatId: null,
  history: [],
  online: true,
};

let snapshot = initialSnapshot;
let nextChatId = 0;
let nextItemId = 0;
let initialization: Promise<void> | null = null;
let engineUsers = 0;
let pollTimer: ReturnType<typeof setInterval> | null = null;
const listeners = new Set<() => void>();
const itemIds = new Map<string, number>();
const retryMessages = new Map<number, { chatId: string; text: string; key: string; step: Step }>();
const appealDrafts = new Map<string, AppealDraft>();
const appealPreviousSteps = new Map<number, Step>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const getSnapshot = () => snapshot;
const getServerSnapshot = () => initialSnapshot;

function publish(next: Snapshot) {
  snapshot = next;
  listeners.forEach((listener) => listener());
}

function itemId(key: string): number {
  const found = itemIds.get(key);
  if (found !== undefined) return found;
  const id = ++nextItemId;
  itemIds.set(key, id);
  return id;
}

function stepForStatus(status: CustomerChatSummary['status']): Step {
  if (status === 'BOT_ANSWERING') return 'answered';
  if (status === 'TEAM_REPLIED') return 'teamReplied';
  if (status === 'SOLVED' || status === 'CLOSED') return 'solved';
  if (status === 'WAITING_FOR_TEAM' || status === 'WAITING_FOR_CUSTOMER') return 'handed';
  return 'ask';
}

function mapSummary(chat: CustomerChatSummary, items: Item[] = []): SavedChat {
  const current = snapshot.history.find((entry) => entry.id === chat.id);
  return {
    id: chat.id,
    title: chat.title,
    updatedAt: Date.parse(chat.updatedAt),
    items: items.length > 0 ? items : (current?.items ?? []),
    step: stepForStatus(chat.status),
    conversationId: chat.id,
    unread: current?.unread ?? false,
  };
}

function mapDetail(chat: CustomerChatDetail): SavedChat {
  const items: Item[] = chat.messages.map((message) => ({
    kind: 'msg',
    id: itemId(`message:${message.id}`),
    at: Date.parse(message.sentAt),
    from: message.from === 'CUSTOMER' ? 'customer' : message.from === 'TEAM' ? 'team' : 'bot',
    text: message.text,
  }));
  if (chat.status === 'SOLVED' || chat.status === 'CLOSED') {
    items.push({
      kind: 'event',
      id: itemId(`solved:${chat.id}`),
      at: Date.parse(chat.updatedAt),
      tone: 'solved',
      text: 'This chat has been marked as solved.',
    });
    items.push({
      kind: 'rating',
      id: itemId(`rating:${chat.id}`),
      at: chat.rating.submittedAt ? Date.parse(chat.rating.submittedAt) : Date.parse(chat.updatedAt),
      stars: chat.rating.stars as RatingStars | null,
      comment: chat.rating.comment,
      done: chat.rating.done,
    });
  }
  if (chat.appeal) {
    const appeal: SentAppeal = {
      id: chat.appeal.id,
      accountId: chat.appeal.accountId,
      sentAt: Date.parse(chat.appeal.sentAt),
      status: chat.appeal.status,
      decisionReason: chat.appeal.decisionReason,
    };
    items.push({
      kind: 'appeal',
      id: itemId(`appeal:${chat.appeal.id}`),
      at: appeal.sentAt,
      appeal,
    });
  }
  const mapped = mapSummary(chat, items);
  if (chat.appeal)
    mapped.step =
      chat.appeal.status === 'UNBLOCKED' || chat.appeal.status === 'KEPT_BLOCKED'
        ? 'appealDecided'
        : 'appealSent';
  else if (chat.appealOffer) mapped.step = 'appealOffer';
  return mapped;
}

function mergeDetail(detail: CustomerChatDetail, previousId = detail.id) {
  const mapped = mapDetail(detail);
  const history = [
    mapped,
    ...snapshot.history.filter((chat) => chat.id !== previousId && chat.id !== mapped.id),
  ].sort((left, right) => right.updatedAt - left.updatedAt);
  const isActive = snapshot.chatId === previousId || snapshot.chatId === detail.id;
  publish({
    ...snapshot,
    history,
    chatId: isActive ? detail.id : snapshot.chatId,
    items: isActive ? mapped.items : snapshot.items,
    step: isActive ? mapped.step : snapshot.step,
    typing: isActive ? false : snapshot.typing,
    online: true,
  });
}

async function loadHistory() {
  await ensureChatSession();
  const summaries = await listCustomerChats();
  publish({ ...snapshot, history: summaries.map((chat) => mapSummary(chat, [])), online: true });
}

async function pollActiveChat() {
  if (snapshot.typing || !snapshot.chatId) return;
  const active = snapshot.history.find((chat) => chat.id === snapshot.chatId);
  if (!active?.conversationId) return;
  mergeDetail(await getCustomerChat(active.conversationId));
}

function startEngine() {
  if (!initialization) {
    initialization = loadHistory().catch((error: unknown) => {
      initialization = null;
      publish({ ...snapshot, online: false });
      throw error;
    });
  }
  if (!pollTimer) {
    pollTimer = setInterval(() => {
      void pollActiveChat().catch(() => publish({ ...snapshot, online: false }));
    }, 5_000);
  }
  void initialization.catch(() => undefined);
}

function send(text: string): SendResult {
  const question = text.trim();
  if (!question) return 'ok';
  if (snapshot.typing) return 'busy';
  const chatId = snapshot.chatId ?? `pending-${Date.now().toString(36)}-${++nextChatId}`;
  const existing = snapshot.history.find((chat) => chat.id === chatId);
  const now = Date.now();
  const message: Item = {
    kind: 'msg',
    id: ++nextItemId,
    at: now,
    from: 'customer',
    text: question,
  };
  const chat: SavedChat = {
    id: chatId,
    title: existing?.title ?? question.slice(0, 48),
    updatedAt: now,
    items: [...(existing?.items ?? []), message],
    step: 'thinking',
    conversationId: existing?.conversationId ?? null,
    unread: false,
  };
  const history = [chat, ...snapshot.history.filter((entry) => entry.id !== chatId)];
  publish({ ...snapshot, items: chat.items, chatId, history, typing: true, step: 'thinking' });
  void persistMessage(chatId, question, message.id, newIdempotencyKey(), existing?.step ?? 'ask');
  return 'busy';
}

async function persistMessage(
  chatId: string,
  text: string,
  optimisticId: number,
  key: string,
  previousStep: Step,
) {
  try {
    await ensureChatSession();
    const local = snapshot.history.find((chat) => chat.id === chatId);
    const detail = local?.conversationId
      ? await sendCustomerMessage(local.conversationId, text, key)
      : await startCustomerChat(text, key);
    mergeDetail(detail, chatId);
    void attachArticleSuggestions(detail, text);
  } catch {
    retryMessages.set(optimisticId, { chatId, text, key, step: previousStep });
    const history = snapshot.history.map((chat) =>
      chat.id === chatId
        ? {
            ...chat,
            step: previousStep,
            items: chat.items.map((item) =>
              item.kind === 'msg' && item.id === optimisticId ? { ...item, failed: true } : item,
            ),
          }
        : chat,
    );
    const active = history.find((chat) => chat.id === snapshot.chatId);
    publish({
      ...snapshot,
      history,
      items: active?.items ?? snapshot.items,
      typing: false,
      step: snapshot.chatId === chatId ? previousStep : snapshot.step,
      online: false,
    });
  }
}

async function attachArticleSuggestions(detail: CustomerChatDetail, query: string) {
  const botMessage = [...detail.messages].reverse().find((message) => message.from === 'BOT');
  if (!botMessage) return;
  try {
    const result = await searchArticles(query, { limit: 5 });
    const chat = snapshot.history.find((entry) => entry.id === detail.id);
    if (!chat) return;
    const targetId = itemId(`message:${botMessage.id}`);
    const items = chat.items.map((item) =>
      item.kind === 'msg' && item.id === targetId
        ? {
            ...item,
            articles: result.data.map(({ id, slug, title }: HelpArticleSummary) => ({
              id,
              slug,
              title,
            })),
          }
        : item,
    );
    const history = snapshot.history.map((entry) =>
      entry.id === detail.id ? { ...entry, items } : entry,
    );
    publish({ ...snapshot, history, ...(snapshot.chatId === detail.id ? { items } : {}) });
  } catch {
    publish({ ...snapshot, online: false });
  }
}

async function updateFromAction(action: () => Promise<CustomerChatDetail>) {
  const currentId = snapshot.chatId;
  const previousStep = snapshot.step;
  publish({ ...snapshot, typing: true, step: 'checking' });
  try {
    const detail = await action();
    mergeDetail(detail, currentId ?? detail.id);
  } catch {
    publish({ ...snapshot, typing: false, step: previousStep, online: false });
  }
}

async function encodeProofFile(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = '';
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

function isProofMimeType(
  value: string,
): value is 'application/pdf' | 'image/jpeg' | 'image/png' {
  return value === 'application/pdf' || value === 'image/jpeg' || value === 'image/png';
}

export function useChat() {
  const state = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  useEffect(() => {
    engineUsers += 1;
    startEngine();
    return () => {
      engineUsers -= 1;
      if (engineUsers === 0 && pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
    };
  }, []);

  const activeChat = snapshot.history.find((chat) => chat.id === snapshot.chatId);
  const latestAppeal = activeChat?.items
    .slice()
    .reverse()
    .find((item) => item.kind === 'appeal');
  const engine: ChatEngine = {
    ...state,
    suggestions: [],
    unread: [],
    appeal: latestAppeal?.kind === 'appeal' ? latestAppeal.appeal : null,
    appealDrafts: new Map(appealDrafts),
    setViewing: () => {},
    send,
    startAppeal: () => {
      if (!snapshot.chatId || snapshot.typing) return;
      const current = snapshot.history.find((chat) => chat.id === snapshot.chatId);
      if (!current?.conversationId || current.items.some((item) => item.kind === 'appeal')) return;
      const id = ++nextItemId;
      appealPreviousSteps.set(id, current.step);
      const form: Item = {
        kind: 'appealForm',
        id,
        at: Date.now(),
        accountId: '',
      };
      const items = [...current.items, form];
      const step: Step = 'appealForm';
      const history = snapshot.history.map((chat) =>
        chat.id === current.id ? { ...chat, items, step } : chat,
      );
      publish({ ...snapshot, items, history, step });
    },
    cancelAppeal: (itemId) => {
      const chatId = snapshot.chatId;
      if (!chatId) return;
      const current = snapshot.history.find((chat) => chat.id === chatId);
      if (!current) return;
      const step = appealPreviousSteps.get(itemId) ?? current.step;
      appealPreviousSteps.delete(itemId);
      appealDrafts.delete(String(itemId));
      const items = current.items.filter((item) => item.id !== itemId);
      const history = snapshot.history.map((chat) =>
        chat.id === current.id ? { ...chat, items, step } : chat,
      );
      publish({ ...snapshot, items, history, step });
    },
    sendAppeal: async (itemId, draft) => {
      const current = snapshot.history.find((chat) => chat.id === snapshot.chatId);
      if (!current?.conversationId) return { ok: false, error: 'Open a conversation first.' };
      if (snapshot.typing) return { ok: false, error: 'Please wait for the current request.' };
      publish({ ...snapshot, typing: true, step: 'checking' });
      try {
        const proof = await Promise.all(
          draft.files.map(async ({ file }) => {
            if (!isProofMimeType(file.type) || file.size > 2_000_000)
              throw new Error('Invalid appeal proof file.');
            return {
              fileName: file.name,
              mimeType: file.type,
              sizeBytes: file.size,
              contentBase64: await encodeProofFile(file),
            };
          }),
        );
        const detail = await submitCustomerAppeal(
          current.conversationId,
          {
            accountId: draft.accountId,
            explanation: draft.reason,
            ...(draft.email ? { contactEmail: draft.email } : {}),
            proof,
          },
          newIdempotencyKey(),
        );
        appealDrafts.delete(String(itemId));
        appealPreviousSteps.delete(itemId);
        mergeDetail(detail, current.id);
        return { ok: true };
      } catch (error) {
        publish({ ...snapshot, typing: false, step: 'appealForm', online: false });
        const message =
          error instanceof ApiError && error.status === 409
            ? 'An appeal for this account is already being reviewed.'
            : 'We could not submit your appeal. Please try again.';
        return { ok: false, error: message };
      }
    },
    askAboutAppeal: () => {
      send('I have a question about this appeal.');
    },
    start: ({ question }) => {
      if (question) send(question);
    },
    retry: (itemId) => {
      const retry = retryMessages.get(itemId);
      if (!retry || snapshot.typing) return;
      retryMessages.delete(itemId);
      publish({ ...snapshot, typing: true, step: 'thinking', online: true });
      void persistMessage(retry.chatId, retry.text, itemId, retry.key, retry.step);
    },
    skipEmail: () => {},
    solved: () => {
      const active = snapshot.history.find((chat) => chat.id === snapshot.chatId);
      const conversationId = active?.conversationId;
      if (conversationId)
        void updateFromAction(() => resolveCustomerChat(conversationId, newIdempotencyKey()));
    },
    stillNeedHelp: () => {
      const active = snapshot.history.find((chat) => chat.id === snapshot.chatId);
      const conversationId = active?.conversationId;
      if (conversationId)
        void updateFromAction(() => handoffCustomerChat(conversationId, newIdempotencyKey()));
    },
    askSomethingElse: () =>
      publish({ ...snapshot, items: [], typing: false, step: 'ask', chatId: null }),
    newChat: () =>
      publish({ ...snapshot, items: [], typing: false, step: 'ask', chatId: null }),
    rate: (itemId, stars, comment, done) => {
      const active = snapshot.history.find((chat) => chat.id === snapshot.chatId);
      if (!active?.conversationId) return;
      const items = snapshot.items.map((item) =>
        item.kind === 'rating' && item.id === itemId ? { ...item, stars, comment, done } : item,
      );
      const history = snapshot.history.map((chat) =>
        chat.id === active.id ? { ...chat, items } : chat,
      );
      publish({ ...snapshot, items, history });
      void rateCustomerChat(active.conversationId, { stars, comment, done }, newIdempotencyKey())
        .then((detail) => mergeDetail(detail))
        .catch(() => publish({ ...snapshot, online: false }));
    },
    teamSolved: () => {
      const active = snapshot.history.find((chat) => chat.id === snapshot.chatId);
      const conversationId = active?.conversationId;
      if (conversationId)
        void updateFromAction(() => resolveCustomerChat(conversationId, newIdempotencyKey()));
    },
    openChat: (id) => {
      const chat = snapshot.history.find((entry) => entry.id === id);
      if (!chat) return;
      publish({ ...snapshot, items: chat.items, chatId: id, typing: true, step: chat.step });
      if (!chat.conversationId) {
        publish({ ...snapshot, items: chat.items, chatId: id, typing: false, step: chat.step });
        return;
      }
      void getCustomerChat(chat.conversationId)
        .then((detail) => mergeDetail(detail, id))
        .catch(() => publish({ ...snapshot, typing: false, online: false }));
    },
    deleteChat: (id) => {
      const history = snapshot.history.filter((chat) => chat.id !== id);
      if (snapshot.chatId === id)
        publish({ ...snapshot, items: [], typing: false, step: 'ask', chatId: null, history });
      else publish({ ...snapshot, history });
    },
    clearHistory: () =>
      publish({ ...snapshot, items: [], typing: false, step: 'ask', chatId: null, history: [] }),
  };
  return { engine, setInline: noopInline, setInlineVisible: noopVisible };
}

function noopInline(_inline: { el: HTMLElement; focus: () => void } | null) {}
function noopVisible(_visible: boolean) {}

export const CHAT_STATUS: Record<'looking' | 'replied' | 'solved', string> = {
  looking: 'Looking into it',
  replied: 'Replied',
  solved: 'Solved',
};

export function chatStatus(chat: SavedChat): 'looking' | 'replied' | 'solved' | null {
  if (chat.step === 'solved') return 'solved';
  if (chat.step === 'teamReplied') return 'replied';
  if (chat.step === 'handed') return 'looking';
  return null;
}
