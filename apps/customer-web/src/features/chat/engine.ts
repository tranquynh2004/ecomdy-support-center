import type {
  CustomerChatDetail,
  CustomerChatSummary,
  HelpArticleSummary,
} from '@ecomdy/contracts';
import { useEffect, useSyncExternalStore } from 'react';
import { searchArticles } from '../../lib/help-api';
import {
  ensureChatSession,
  getCustomerChat,
  handoffCustomerChat,
  hideAllCustomerChats,
  hideCustomerChat,
  listCustomerChats,
  newIdempotencyKey,
  rateCustomerChat,
  resolveCustomerChat,
  sendCustomerMessage,
  submitCustomerAppeal,
  startCustomerChat,
} from './chat-api';
import { ApiError } from '../../lib/api-client';

const HANDOFF_REPLY_TEXT =
  "Thanks for your message. We're looking into it, please check back here for a reply.";

export type From = 'bot' | 'customer';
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
type CommitTransition = (commit: () => void) => void;

export type Step =
  | 'ask'
  | 'open'
  | 'thinking'
  | 'answered'
  | 'email'
  | 'checking'
  | 'handed'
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
  actionError: string | null;
  historyError: string | null;
  historyMutating: boolean;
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
  saveAppealDraft: (itemId: number, draft: AppealDraft) => void;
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
  deleteChat: (id: string, transition?: CommitTransition) => Promise<boolean>;
  clearHistory: (transition?: CommitTransition) => Promise<boolean>;
}

interface Snapshot {
  items: Item[];
  typing: boolean;
  step: Step;
  chatId: string | null;
  history: SavedChat[];
  online: boolean;
  actionError: string | null;
  historyError: string | null;
  historyMutating: boolean;
}

const initialSnapshot: Snapshot = {
  items: [],
  typing: false,
  step: 'ask',
  chatId: null,
  history: [],
  online: true,
  actionError: null,
  historyError: null,
  historyMutating: false,
};

let snapshot = initialSnapshot;
let nextChatId = 0;
let nextItemId = 0;
let initialization: Promise<void> | null = null;
let engineUsers = 0;
let pollTimer: ReturnType<typeof setTimeout> | null = null;
let pollInFlight = false;
let pollRequested = false;
let pollRetryAt = 0;
let pollVisibilityListening = false;
const listeners = new Set<() => void>();
const itemIds = new Map<string, number>();
const retryMessages = new Map<number, { chatId: string; text: string; key: string; step: Step }>();
const hiddenConversationIds = new Set<string>();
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

function actionErrorMessage(error: unknown): string {
  return error instanceof ApiError && error.status === 429
    ? 'Please wait a moment before trying again.'
    : 'Something went wrong. Please try again.';
}

function itemId(key: string): number {
  const found = itemIds.get(key);
  if (found !== undefined) return found;
  const id = ++nextItemId;
  itemIds.set(key, id);
  return id;
}

function stepForStatus(status: CustomerChatSummary['status']): Step {
  if (status === 'SOLVED' || status === 'CLOSED') return 'solved';
  return 'open';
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
    from: message.from === 'CUSTOMER' ? 'customer' : 'bot',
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
      at: chat.rating.submittedAt
        ? Date.parse(chat.rating.submittedAt)
        : Date.parse(chat.updatedAt),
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
  else if (chat.status === 'OPEN') {
    const latestMessage = chat.messages[chat.messages.length - 1];
    mapped.step =
      latestMessage?.from === 'CUSTOMER' || latestMessage?.text === HANDOFF_REPLY_TEXT
        ? 'handed'
        : 'answered';
  }
  return mapped;
}

function mergeDetail(detail: CustomerChatDetail, previousId = detail.id) {
  if (hiddenConversationIds.has(detail.id)) return;
  const previous = snapshot.history.find((chat) => chat.id === previousId || chat.id === detail.id);
  const mapped = mapDetail(detail);
  const appealForm = previous?.items.find((item) => item.kind === 'appealForm');
  if (appealForm && !mapped.items.some((item) => item.kind === 'appeal')) {
    mapped.items.push(appealForm);
    mapped.step = 'appealForm';
  }
  const articlesByMessageId = new Map<number, ArticleRef[]>();
  for (const item of previous?.items ?? []) {
    if (item.kind === 'msg' && item.articles) articlesByMessageId.set(item.id, item.articles);
  }
  mapped.items = mapped.items.map((item) => {
    if (item.kind !== 'msg' || item.articles) return item;
    const articles = articlesByMessageId.get(item.id);
    return articles ? { ...item, articles } : item;
  });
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
  publish({
    ...snapshot,
    history: summaries
      .filter((chat) => !hiddenConversationIds.has(chat.id))
      .map((chat) => mapSummary(chat, [])),
    online: true,
  });
}

async function pollActiveChat() {
  if (document.visibilityState !== 'visible') return;
  if (pollInFlight) {
    pollRequested = true;
    return;
  }
  if (snapshot.typing || !snapshot.chatId) return;
  const active = snapshot.history.find((chat) => chat.id === snapshot.chatId);
  if (!active?.conversationId) return;
  pollInFlight = true;
  try {
    mergeDetail(await getCustomerChat(active.conversationId));
  } finally {
    pollInFlight = false;
  }
}

function scheduleActivePoll(delay = 5_000) {
  if (pollTimer) clearTimeout(pollTimer);
  pollTimer = null;
  if (engineUsers === 0 || document.visibilityState !== 'visible') return;
  pollTimer = setTimeout(
    () => {
      pollTimer = null;
      void pollActiveChat()
        .catch((error: unknown) => {
          publish({ ...snapshot, online: error instanceof ApiError });
          if (
            error instanceof ApiError &&
            error.status === 429 &&
            error.retryAfterSeconds !== null &&
            error.retryAfterSeconds > 0
          )
            pollRetryAt = Date.now() + error.retryAfterSeconds * 1_000;
        })
        .finally(() => {
          const nextDelay = pollRequested ? 0 : 5_000;
          pollRequested = false;
          scheduleActivePoll(nextDelay);
        });
    },
    Math.max(delay, pollRetryAt - Date.now(), 0),
  );
}

function onChatVisibilityChange() {
  if (document.visibilityState === 'hidden') {
    if (pollTimer) clearTimeout(pollTimer);
    pollTimer = null;
    return;
  }
  scheduleActivePoll(0);
}

function startEngine() {
  if (!initialization) {
    initialization = loadHistory().catch((error: unknown) => {
      initialization = null;
      publish({ ...snapshot, online: false });
      throw error;
    });
  }
  if (!pollVisibilityListening) {
    document.addEventListener('visibilitychange', onChatVisibilityChange);
    pollVisibilityListening = true;
  }
  scheduleActivePoll();
  void initialization.catch(() => undefined);
}

function send(text: string): SendResult {
  const question = text.trim();
  if (!question) return 'ok';
  if (snapshot.typing || snapshot.historyMutating) return 'busy';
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
  publish({
    ...snapshot,
    items: chat.items,
    chatId,
    history,
    typing: true,
    step: 'thinking',
    actionError: null,
  });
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
  } catch (error: unknown) {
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
      online: error instanceof ApiError ? true : false,
      actionError: actionErrorMessage(error),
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
  } catch (error: unknown) {
    publish({ ...snapshot, online: false });
  }
}

async function updateFromAction(action: () => Promise<CustomerChatDetail>, successStep?: Step) {
  if (snapshot.typing) return;
  const currentId = snapshot.chatId;
  const previousStep = snapshot.step;
  publish({ ...snapshot, typing: true, step: 'checking', actionError: null });
  let succeeded = false;
  try {
    const detail = await action();
    mergeDetail(detail, currentId ?? detail.id);
    if (successStep) {
      const targetId = currentId ?? detail.id;
      const history = snapshot.history.map((chat) =>
        chat.id === targetId ? { ...chat, step: successStep } : chat,
      );
      publish({
        ...snapshot,
        history,
        ...(snapshot.chatId === targetId ? { step: successStep } : {}),
      });
    }
    succeeded = true;
  } catch (error) {
    publish({ ...snapshot, actionError: actionErrorMessage(error) });
  } finally {
    publish({
      ...snapshot,
      typing: false,
      ...(!succeeded ? { step: previousStep } : {}),
    });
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

function isProofMimeType(value: string): value is 'application/pdf' | 'image/jpeg' | 'image/png' {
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
        clearTimeout(pollTimer);
        pollTimer = null;
      }
      if (engineUsers === 0 && pollVisibilityListening) {
        document.removeEventListener('visibilitychange', onChatVisibilityChange);
        pollVisibilityListening = false;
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
      appealDrafts.set(String(id), { accountId: '', reason: '', email: '', files: [] });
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
      publish({ ...snapshot, items, history, step, actionError: null });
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
    saveAppealDraft: (itemId, draft) => {
      appealDrafts.set(String(itemId), draft);
    },
    sendAppeal: async (itemId, draft) => {
      const current = snapshot.history.find((chat) => chat.id === snapshot.chatId);
      if (!current?.conversationId) return { ok: false, error: 'Open a conversation first.' };
      if (snapshot.typing) return { ok: false, error: 'Please wait for the current request.' };
      appealDrafts.set(String(itemId), draft);
      const previousStep = snapshot.step;
      publish({ ...snapshot, typing: true, step: 'checking', actionError: null });
      let succeeded = false;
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
        succeeded = true;
        return { ok: true };
      } catch (error) {
        const message = actionErrorMessage(error);
        return { ok: false, error: message };
      } finally {
        publish({
          ...snapshot,
          typing: false,
          ...(!succeeded ? { step: previousStep } : {}),
        });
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
      publish({ ...snapshot, typing: true, step: 'thinking', online: true, actionError: null });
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
      if (snapshot.typing || snapshot.step === 'handed') return;
      const active = snapshot.history.find((chat) => chat.id === snapshot.chatId);
      const conversationId = active?.conversationId;
      if (conversationId)
        void updateFromAction(
          () => handoffCustomerChat(conversationId, newIdempotencyKey()),
          'handed',
        );
    },
    askSomethingElse: () =>
      publish({
        ...snapshot,
        items: [],
        typing: false,
        step: 'ask',
        chatId: null,
        actionError: null,
      }),
    newChat: () =>
      publish({
        ...snapshot,
        items: [],
        typing: false,
        step: 'ask',
        chatId: null,
        actionError: null,
      }),
    rate: (itemId, stars, comment, done) => {
      const active = snapshot.history.find((chat) => chat.id === snapshot.chatId);
      if (!active?.conversationId) return;
      const items = snapshot.items.map((item) =>
        item.kind === 'rating' && item.id === itemId ? { ...item, stars, comment, done } : item,
      );
      const history = snapshot.history.map((chat) =>
        chat.id === active.id ? { ...chat, items } : chat,
      );
      publish({ ...snapshot, items, history, actionError: null });
      void rateCustomerChat(active.conversationId, { stars, comment, done }, newIdempotencyKey())
        .then((detail) => mergeDetail(detail))
        .catch((error: unknown) =>
          publish({ ...snapshot, actionError: actionErrorMessage(error) }),
        );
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
        .catch((error: unknown) =>
          publish({
            ...snapshot,
            typing: false,
            online: error instanceof ApiError ? true : false,
            actionError: actionErrorMessage(error),
          }),
        );
    },
    deleteChat: async (id, transition) => {
      const chat = snapshot.history.find((entry) => entry.id === id);
      if (!chat) return true;
      if (!chat.conversationId) {
        publish({
          ...snapshot,
          historyError: 'This chat is still being saved. Try again in a moment.',
        });
        return false;
      }
      if (snapshot.historyMutating) return false;

      const conversationId = chat.conversationId;
      publish({ ...snapshot, historyError: null, historyMutating: true });
      try {
        await hideCustomerChat(conversationId);
      } catch {
        publish({
          ...snapshot,
          historyError: "Couldn't delete this chat. Please try again.",
          historyMutating: false,
        });
        return false;
      }

      hiddenConversationIds.add(conversationId);
      const commit = () => {
        const history = snapshot.history.filter((entry) => entry.id !== id);
        publish({
          ...snapshot,
          ...(snapshot.chatId === id
            ? { items: [], typing: false, step: 'ask' as const, chatId: null }
            : {}),
          history,
          historyError: null,
          historyMutating: false,
        });
      };
      if (transition) transition(commit);
      else commit();
      return true;
    },
    clearHistory: async (transition) => {
      const chats = snapshot.history;
      if (chats.length === 0) return true;
      if (chats.some((chat) => !chat.conversationId)) {
        publish({
          ...snapshot,
          historyError: 'Wait for the current chat to finish saving before clearing history.',
        });
        return false;
      }
      if (snapshot.historyMutating) return false;

      const conversationIds = chats
        .map((chat) => chat.conversationId)
        .filter((id): id is string => id !== null);
      const conversationIdSet = new Set(conversationIds);
      publish({ ...snapshot, historyError: null, historyMutating: true });
      try {
        await hideAllCustomerChats();
      } catch {
        publish({
          ...snapshot,
          historyError: "Couldn't clear your chats. Please try again.",
          historyMutating: false,
        });
        return false;
      }

      conversationIds.forEach((id) => hiddenConversationIds.add(id));
      const commit = () => {
        const history = snapshot.history.filter(
          (chat) => !chat.conversationId || !conversationIdSet.has(chat.conversationId),
        );
        const activeChatWasCleared =
          snapshot.chatId !== null && conversationIdSet.has(snapshot.chatId);
        publish({
          ...snapshot,
          ...(activeChatWasCleared
            ? { items: [], typing: false, step: 'ask' as const, chatId: null }
            : {}),
          history,
          historyError: null,
          historyMutating: false,
        });
      };
      if (transition) transition(commit);
      else commit();
      return true;
    },
  };
  return { engine, setInline: noopInline, setInlineVisible: noopVisible };
}

function noopInline(_inline: { el: HTMLElement; focus: () => void } | null) {}
function noopVisible(_visible: boolean) {}

export const CHAT_STATUS: Record<'open' | 'looking' | 'solved', string> = {
  open: 'Open',
  looking: 'Looking into it',
  solved: 'Solved',
};

export function chatStatus(chat: SavedChat): 'open' | 'looking' | 'solved' | null {
  if (chat.step === 'solved') return 'solved';
  if (chat.step === 'handed') return 'looking';
  if (chat.step === 'open') return 'open';
  return null;
}
