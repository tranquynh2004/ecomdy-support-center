import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CustomerChatDetail } from '@ecomdy/contracts';

const detail: CustomerChatDetail = {
  id: '111111111111111111111111',
  title: 'Help',
  status: 'OPEN',
  createdAt: '2026-12-31T00:00:00.000Z',
  updatedAt: '2026-12-31T00:00:00.000Z',
  messages: [
    {
      id: '222222222222222222222222',
      from: 'CUSTOMER',
      text: 'Help',
      sentAt: '2026-12-31T00:00:00.000Z',
    },
    {
      id: '333333333333333333333333',
      from: 'BOT',
      text: 'Here is an answer.',
      sentAt: '2026-12-31T00:00:01.000Z',
    },
  ],
  rating: { stars: null, comment: null, submittedAt: null, done: false },
  appeal: null,
  appealOffer: false,
};

async function settleAsyncWork() {
  for (let index = 0; index < 8; index += 1) await Promise.resolve();
}

describe('customer chat actions', () => {
  afterEach(() => {
    vi.doUnmock('./chat-api');
    vi.doUnmock('../../lib/help-api');
    vi.doUnmock('react');
    vi.resetModules();
  });

  it('restores the handoff button after 429 and ignores duplicate or already-handed clicks', async () => {
    vi.resetModules();
    const handedOffDetail: CustomerChatDetail = {
      ...detail,
      waitingForTeam: true,
      messages: [
        ...detail.messages,
        {
          id: '444444444444444444444444',
          from: 'BOT',
          text: "Thanks for your message. We're looking into it, please check back here for a reply.",
          sentAt: '2026-12-31T00:00:02.000Z',
        },
      ],
    };
    const startCustomerChat = vi.fn(async () => detail);
    const getCustomerChat = vi.fn(async () => detail);
    const handoffCustomerChat = vi.fn(async () => handedOffDetail);
    vi.doMock('./chat-api', () => ({
      ensureChatSession: async () => {},
      getCustomerChat,
      handoffCustomerChat,
      hideAllCustomerChats: async () => {},
      hideCustomerChat: async () => {},
      listCustomerChats: async () => [],
      newIdempotencyKey: () => 'test-key-123',
      rateCustomerChat: async () => detail,
      resolveCustomerChat: async () => detail,
      sendCustomerMessage: async () => detail,
      startCustomerChat,
      submitCustomerAppeal: async () => detail,
    }));
    vi.doMock('../../lib/help-api', () => ({
      searchArticles: async () => ({ data: [] }),
    }));
    vi.doMock('react', () => ({
      useEffect: () => {},
      useSyncExternalStore: (_subscribe: unknown, getSnapshot: () => unknown) => getSnapshot(),
    }));

    const [{ useChat }, { ApiError }] = await Promise.all([
      import('./engine'),
      import('../../lib/api-client'),
    ]);
    handoffCustomerChat.mockRejectedValueOnce(
      new ApiError(429, 'RATE_LIMITED', 'Too many requests.'),
    );

    useChat().engine.start({ question: 'Help' });
    await settleAsyncWork();
    expect(startCustomerChat).toHaveBeenCalledOnce();

    let engine = useChat().engine;
    engine.stillNeedHelp();
    engine.stillNeedHelp();
    expect(handoffCustomerChat).toHaveBeenCalledOnce();
    await settleAsyncWork();

    engine = useChat().engine;
    expect(engine.actionError).toBe('Please wait a moment before trying again.');
    expect(engine.typing).toBe(false);
    expect(engine.step).toBe('answered');

    engine.stillNeedHelp();
    await settleAsyncWork();
    expect(handoffCustomerChat).toHaveBeenCalledTimes(2);
    expect(useChat().engine.step).toBe('handed');

    getCustomerChat.mockResolvedValue(handedOffDetail);
    useChat().engine.openChat(detail.id);
    await settleAsyncWork();
    engine = useChat().engine;
    expect(engine.step).toBe('handed');
    engine.stillNeedHelp();
    expect(handoffCustomerChat).toHaveBeenCalledTimes(2);
  });

  it('keeps an open appeal form and its draft when chat detail is refreshed', async () => {
    vi.resetModules();
    const getCustomerChat = vi.fn(async () => detail);
    vi.doMock('./chat-api', () => ({
      ensureChatSession: async () => {},
      getCustomerChat,
      handoffCustomerChat: async () => detail,
      hideAllCustomerChats: async () => {},
      hideCustomerChat: async () => {},
      listCustomerChats: async () => [],
      newIdempotencyKey: () => 'test-key-123',
      rateCustomerChat: async () => detail,
      resolveCustomerChat: async () => detail,
      sendCustomerMessage: async () => detail,
      startCustomerChat: async () => detail,
      submitCustomerAppeal: async () => detail,
    }));
    vi.doMock('../../lib/help-api', () => ({
      searchArticles: async () => ({ data: [] }),
    }));
    vi.doMock('react', () => ({
      useEffect: () => {},
      useSyncExternalStore: (_subscribe: unknown, getSnapshot: () => unknown) => getSnapshot(),
    }));

    const { useChat } = await import('./engine');
    useChat().engine.start({ question: 'Help' });
    await settleAsyncWork();

    let engine = useChat().engine;
    expect(engine.typing).toBe(false);
    expect(engine.chatId).toBe(detail.id);
    engine.startAppeal();
    engine = useChat().engine;
    const form = engine.items.find((item) => item.kind === 'appealForm');
    expect(form?.kind).toBe('appealForm');
    if (form?.kind !== 'appealForm') throw new Error('Appeal form was not opened.');
    const draft = {
      accountId: 'account-123',
      reason: 'Please review this block.',
      email: 'customer@example.com',
      files: [],
    };
    engine.saveAppealDraft(form.id, draft);

    engine.openChat(detail.id);
    await settleAsyncWork();
    engine = useChat().engine;
    expect(engine.step).toBe('appealForm');
    expect(engine.items.some((item) => item.kind === 'appealForm')).toBe(true);
    expect(engine.appealDrafts.get(String(form.id))).toEqual(draft);
    expect(getCustomerChat).toHaveBeenCalledOnce();
  });

  it('accepts each message, keeps server articles and keeps the waiting status from history', async () => {
    vi.resetModules();
    const article = { id: 'a1', slug: 'top-up', title: 'Top up' };
    const waiting: CustomerChatDetail = {
      ...detail,
      waitingForTeam: true,
      messages: detail.messages.map((message) =>
        message.from === 'BOT' ? { ...message, articles: [article] } : message,
      ),
    };
    const summary = {
      id: detail.id,
      title: detail.title,
      status: detail.status,
      updatedAt: detail.updatedAt,
      waitingForTeam: true,
    };
    vi.doMock('./chat-api', () => ({
      ensureChatSession: async () => {},
      listCustomerChats: async () => [summary],
      newIdempotencyKey: () => 'test-key-123',
      startCustomerChat: async () => waiting,
      sendCustomerMessage: async () => waiting,
    }));
    vi.doMock('react', () => ({
      useEffect: (effect: () => void) => effect(),
      useSyncExternalStore: (_subscribe: unknown, getSnapshot: () => unknown) => getSnapshot(),
    }));
    vi.stubGlobal('document', {
      visibilityState: 'hidden',
      addEventListener: () => {},
      removeEventListener: () => {},
    });

    const { useChat, chatStatus } = await import('./engine');
    useChat();
    await settleAsyncWork();
    const [saved] = useChat().engine.history;
    expect(saved && chatStatus(saved)).toBe('looking');

    expect(useChat().engine.send('First')).toBe('ok');
    await settleAsyncWork();
    expect(useChat().engine.step).toBe('handed');
    expect(useChat().engine.send('Second')).toBe('ok');
    await settleAsyncWork();
    expect(useChat().engine.items).toContainEqual(
      expect.objectContaining({ from: 'bot', articles: [article] }),
    );
    vi.unstubAllGlobals();
  });
});
