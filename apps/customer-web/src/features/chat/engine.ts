import type { HelpArticleSummary } from '@ecomdy/contracts';
import { useSyncExternalStore } from 'react';
import { ApiError } from '../../lib/api-client';
import { searchArticles } from '../../lib/help-api';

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
}
export type AppealSendResult = { ok: false; error: string };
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
  conversationId: null;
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

const CHAT_MESSAGE = "Chat isn't available yet, your question wasn't sent";
const EMPTY_SEARCH_MESSAGE = 'No matching help articles.';
const SEARCH_ERROR_MESSAGE = "Couldn't search help articles. Try again.";
let nextChatId = 0;
let nextItemId = 0;
const pendingSearches = new Map<string, number>();

const initialSnapshot: Snapshot = {
  items: [],
  typing: false,
  step: 'ask',
  chatId: null,
  history: [],
};

interface Snapshot {
  items: Item[];
  typing: boolean;
  step: Step;
  chatId: string | null;
  history: SavedChat[];
}

let snapshot = initialSnapshot;

const listeners = new Set<() => void>();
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

function addSearchResults(chatId: string, statusId: number, articles: HelpArticleSummary[]) {
  const chat = snapshot.history.find((entry) => entry.id === chatId);
  const statusMessage = chat?.items.find(
    (item): item is Extract<Item, { kind: 'msg' }> => item.kind === 'msg' && item.id === statusId,
  );
  if (!statusMessage) {
    finishSearch(chatId);
    return;
  }
  const message: Item = {
    ...statusMessage,
    text: articles.length > 0 ? CHAT_MESSAGE : `${CHAT_MESSAGE}\n\n${EMPTY_SEARCH_MESSAGE}`,
    articles: articles.map(({ id, slug, title }) => ({ id, slug, title })),
  };
  updateSearchMessage(chatId, statusId, message);
}

function finishSearch(chatId: string) {
  const count = Math.max(0, (pendingSearches.get(chatId) ?? 1) - 1);
  if (count === 0) pendingSearches.delete(chatId);
  else pendingSearches.set(chatId, count);
}

function updateSearchMessage(chatId: string, statusId: number, message: Item) {
  finishSearch(chatId);
  const history = snapshot.history.map((chat) =>
    chat.id === chatId
      ? {
          ...chat,
          updatedAt: Date.now(),
          items: chat.items.map((item) => (item.id === statusId ? message : item)),
        }
      : chat,
  );
  const active = history.find((chat) => chat.id === snapshot.chatId);
  publish({
    ...snapshot,
    history,
    items: active?.items ?? snapshot.items,
    typing: !!snapshot.chatId && (pendingSearches.get(snapshot.chatId) ?? 0) > 0,
  });
}

function send(text: string): SendResult {
  const question = text.trim();
  if (!question) return 'ok';
  const chatId = snapshot.chatId ?? `chat-${Date.now().toString(36)}-${++nextChatId}`;
  const existing = snapshot.history.find((chat) => chat.id === chatId);
  const now = Date.now();
  const userMessage: Item = {
    kind: 'msg',
    id: ++nextItemId,
    at: now,
    from: 'customer',
    text: question,
  };
  const statusMessage: Item = {
    kind: 'msg',
    id: ++nextItemId,
    at: now,
    from: 'bot',
    text: CHAT_MESSAGE,
  };
  const items = [...(existing?.items ?? []), userMessage, statusMessage];
  const chat: SavedChat = {
    id: chatId,
    title: existing?.title ?? question.slice(0, 48),
    updatedAt: now,
    items,
    step: 'ask',
    conversationId: null,
    unread: false,
  };
  const history = [chat, ...snapshot.history.filter((entry) => entry.id !== chatId)];
  pendingSearches.set(chatId, (pendingSearches.get(chatId) ?? 0) + 1);
  publish({ ...snapshot, items, chatId, history, typing: true, step: 'ask' });

  void searchArticles(question, { limit: 5 })
    .then((response) => addSearchResults(chatId, statusMessage.id, response.data))
    .catch((error: unknown) => {
      const message =
        error instanceof ApiError && error.status === 429
          ? `${CHAT_MESSAGE}\n\nToo many searches. Try again later.`
          : `${CHAT_MESSAGE}\n\n${SEARCH_ERROR_MESSAGE}`;
      updateSearchMessage(chatId, statusMessage.id, { ...statusMessage, text: message });
    });
  return 'busy';
}

export function useChat() {
  const state = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const engine: ChatEngine = {
    ...state,
    online: true,
    suggestions: [],
    unread: [],
    appeal: null,
    appealDrafts: new Map(),
    setViewing: () => {},
    send,
    startAppeal: () => {},
    cancelAppeal: () => {},
    sendAppeal: async () => ({ ok: false, error: 'Appeals are unavailable.' }),
    askAboutAppeal: () => {},
    start: ({ question }) => {
      if (question) send(question);
    },
    retry: () => {},
    skipEmail: () => {},
    solved: () => {},
    stillNeedHelp: () => {},
    askSomethingElse: () => {},
    newChat: () =>
      publish({ items: [], typing: false, step: 'ask', chatId: null, history: snapshot.history }),
    rate: () => {},
    teamSolved: () => {},
    openChat: (id) => {
      const chat = snapshot.history.find((entry) => entry.id === id);
      if (chat) {
        publish({
          ...snapshot,
          items: chat.items,
          chatId: id,
          typing: (pendingSearches.get(id) ?? 0) > 0,
          step: 'ask',
        });
      }
    },
    deleteChat: (id) => {
      const history = snapshot.history.filter((chat) => chat.id !== id);
      if (snapshot.chatId === id)
        publish({ items: [], typing: false, step: 'ask', chatId: null, history });
      else publish({ ...snapshot, history });
    },
    clearHistory: () =>
      publish({ items: [], typing: false, step: 'ask', chatId: null, history: [] }),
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

export function chatStatus(_chat: SavedChat): 'looking' | 'replied' | 'solved' | null {
  return null;
}
