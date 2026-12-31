import {
  customerChatDeleteResponseSchema,
  customerChatDetailResponseSchema,
  customerChatSessionResponseSchema,
  customerChatSummaryResponseSchema,
  customerAppealLookupResponseSchema,
  type CustomerAppealInput,
  type CustomerChatDetail,
  type CustomerChatSummary,
} from '@ecomdy/contracts';
import { apiFetch } from '../../lib/api-client';

const PAGE_LIMIT = 100;
const MAX_PAGES = 100;

export function newIdempotencyKey(): string {
  return crypto.randomUUID().replace(/-/g, '');
}

export async function ensureChatSession(): Promise<void> {
  await apiFetch('/public/chat/session', customerChatSessionResponseSchema);
}

export async function listCustomerChats(): Promise<CustomerChatSummary[]> {
  const chats: CustomerChatSummary[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const params = new URLSearchParams({ limit: String(PAGE_LIMIT) });
    if (cursor) params.set('cursor', cursor);
    const result = await apiFetch(
      `/public/chat/conversations?${params.toString()}`,
      customerChatSummaryResponseSchema,
    );
    chats.push(...result.data);
    if (!result.meta.hasMore) return chats;
    if (!result.meta.nextCursor) throw new Error('Chat history response has no next cursor.');
    cursor = result.meta.nextCursor;
  }
  throw new Error('Chat history exceeded the maximum page count.');
}

export async function getCustomerChat(id: string): Promise<CustomerChatDetail> {
  const result = await apiFetch(
    `/public/chat/conversations/${encodeURIComponent(id)}`,
    customerChatDetailResponseSchema,
  );
  return result.data;
}

export async function hideCustomerChat(id: string): Promise<void> {
  await apiFetch(
    `/public/chat/conversations/${encodeURIComponent(id)}`,
    customerChatDeleteResponseSchema,
    { method: 'DELETE', json: {} },
  );
}

export async function hideAllCustomerChats(): Promise<void> {
  await apiFetch('/public/chat/conversations', customerChatDeleteResponseSchema, {
    method: 'DELETE',
    json: {},
  });
}

export async function startCustomerChat(
  text: string,
  key: string,
): Promise<CustomerChatDetail> {
  const result = await apiFetch(
    '/public/chat/conversations',
    customerChatDetailResponseSchema,
    { method: 'POST', json: { text }, idempotencyKey: key },
  );
  return result.data;
}

export async function sendCustomerMessage(
  id: string,
  text: string,
  key: string,
): Promise<CustomerChatDetail> {
  const result = await apiFetch(
    `/public/chat/conversations/${encodeURIComponent(id)}/messages`,
    customerChatDetailResponseSchema,
    { method: 'POST', json: { text }, idempotencyKey: key },
  );
  return result.data;
}

export async function handoffCustomerChat(id: string, key: string): Promise<CustomerChatDetail> {
  const result = await apiFetch(
    `/public/chat/conversations/${encodeURIComponent(id)}/handoff`,
    customerChatDetailResponseSchema,
    { method: 'POST', json: {}, idempotencyKey: key },
  );
  return result.data;
}

export async function resolveCustomerChat(id: string, key: string): Promise<CustomerChatDetail> {
  const result = await apiFetch(
    `/public/chat/conversations/${encodeURIComponent(id)}/resolution`,
    customerChatDetailResponseSchema,
    { method: 'POST', json: {}, idempotencyKey: key },
  );
  return result.data;
}

export async function rateCustomerChat(
  id: string,
  rating: { stars: number; comment: string | null; done: boolean },
  key: string,
): Promise<CustomerChatDetail> {
  const result = await apiFetch(
    `/public/chat/conversations/${encodeURIComponent(id)}/rating`,
    customerChatDetailResponseSchema,
    { method: 'POST', json: rating, idempotencyKey: key },
  );
  return result.data;
}

export async function lookupCustomerAppeal(accountId: string) {
  const params = new URLSearchParams({ accountId });
  const result = await apiFetch(
    `/public/chat/appeals/lookup?${params.toString()}`,
    customerAppealLookupResponseSchema,
  );
  return result.data.result;
}

export async function submitCustomerAppeal(
  conversationId: string,
  input: CustomerAppealInput,
  key: string,
): Promise<CustomerChatDetail> {
  const result = await apiFetch(
    `/public/chat/conversations/${encodeURIComponent(conversationId)}/appeals`,
    customerChatDetailResponseSchema,
    { method: 'POST', json: input, idempotencyKey: key },
  );
  return result.data;
}
