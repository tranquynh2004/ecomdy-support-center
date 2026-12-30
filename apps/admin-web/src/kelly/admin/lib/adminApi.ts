import {
  staffConversationResponseSchema,
  staffConversationsResponseSchema,
  staffInternalNoteResponseSchema,
  staffInternalNotesResponseSchema,
  staffTeamResponseSchema,
  type StaffConversationDetail,
  type StaffConversationMessage,
  type StaffConversationSummary,
} from '@ecomdy/contracts';
import { ApiError, apiFetch } from '@/lib/api-client';
import { api as shared, NotAllowedError, NotFoundError } from '@/kelly/shared/api';
import type {
  AdminViewer,
  Agent,
  Conversation,
  ConversationStatus,
  ID,
  InternalNote,
  IssueType,
  Partner,
  Product,
} from '@/kelly/shared/types';

export * from '@/kelly/shared/api';
export { handoverAt } from './handover';

const statuses: Record<StaffConversationSummary['status'], ConversationStatus> = {
  BOT_ANSWERING: 'bot_answering',
  WAITING_FOR_TEAM: 'waiting_for_team',
  TEAM_REPLIED: 'team_replied',
  WAITING_FOR_CUSTOMER: 'waiting_for_customer',
  SOLVED: 'solved',
  CLOSED: 'closed',
};
const issueTypes: Record<Exclude<StaffConversationSummary['issueType'], null>, IssueType> = {
  PAYMENT: 'payment',
  AD_ACCOUNT: 'ad_account',
  ACCOUNT_BLOCKED: 'account_blocked',
  GENERAL: 'general',
  PRE_SALES: 'pre_sales',
};
const messageTypes: Record<StaffConversationMessage['from'], 'bot' | 'customer' | 'team'> = {
  BOT: 'bot',
  CUSTOMER: 'customer',
  TEAM: 'team',
};
const handledByTypes: Record<StaffConversationSummary['handledBy'], 'partner' | 'ecomdy'> = {
  PARTNER: 'partner',
  ECOMDY: 'ecomdy',
};
const urgencyTypes: Record<StaffConversationSummary['urgency'], 'urgent' | 'normal' | 'low'> = {
  URGENT: 'urgent',
  NORMAL: 'normal',
  LOW: 'low',
};

function toConversation(raw: StaffConversationDetail | StaffConversationSummary): Conversation {
  const messages = 'messages' in raw ? raw.messages : [];
  return {
    id: raw.id,
    title: raw.title ?? undefined,
    summary: raw.summary ?? undefined,
    customer: {
      email: raw.customer.email,
      knownAccount: raw.customer.knownAccount,
      productIds: raw.customer.productIds,
      ...(raw.customer.accountId ? { accountId: raw.customer.accountId } : {}),
    },
    productId: raw.productId,
    productName: raw.productName,
    partnerId: raw.partnerId,
    partnerName: raw.partnerName,
    handledBy: handledByTypes[raw.handledBy],
    escalation: raw.escalation
      ? {
          state: raw.escalation.state === 'ESCALATED' ? 'escalated' : 'sent_back',
          note: raw.escalation.note,
          agentId: raw.escalation.agentId,
          at: raw.escalation.at,
        }
      : null,
    entry: raw.entry === 'PRODUCT_CHAT' ? 'product_chat' : 'website',
    issueType: raw.issueType ? issueTypes[raw.issueType] : null,
    status: statuses[raw.status],
    urgency: urgencyTypes[raw.urgency],
    replyTimeHours: raw.replyTimeHours,
    assigneeId: raw.assigneeId,
    appealId: raw.appealId,
    messages: messages.map((message) => ({
      id: message.id,
      conversationId: message.conversationId,
      from: messageTypes[message.from],
      text: message.text,
      sentAt: message.sentAt,
      ...(message.agentId ? { agentId: message.agentId } : {}),
      ...(message.articleIds ? { articleIds: message.articleIds } : {}),
    })),
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
  };
}

function toAgent(member: {
  id: string;
  email: string;
  displayName: string;
  role: 'ADMIN' | 'AGENT';
  side: 'ECOMDY' | 'PARTNER';
  partnerId: string | null;
}): Agent {
  return {
    id: member.id,
    firstName: member.displayName.split(' ')[0] ?? member.displayName,
    team: member.side === 'ECOMDY' ? 'ecomdy' : 'partner',
    partnerId: member.partnerId,
    email: member.email,
    role: member.role === 'ADMIN' ? 'admin' : 'agent',
    status: 'active',
  };
}

function translateError(error: unknown): never {
  if (error instanceof ApiError && error.status === 404)
    throw new NotFoundError(error.message);
  if (error instanceof ApiError && error.status === 403)
    throw new NotAllowedError(error.message);
  throw error;
}

async function listConversations(
  _viewer: AdminViewer,
  filter: NonNullable<Parameters<typeof shared.listConversations>[1]> = {},
): Promise<Conversation[]> {
  const params = new URLSearchParams({ limit: '100' });
  for (const status of filter.status ?? []) params.append('status', status.toUpperCase());
  if (filter.assigneeId === null) params.set('unassigned', 'true');
  else if (filter.assigneeId) params.set('assignee', filter.assigneeId);
  if (filter.productId) params.set('productId', filter.productId);
  if (filter.partnerId) params.set('partnerId', filter.partnerId);
  if (filter.handledBy) params.set('handledBy', filter.handledBy.toUpperCase());
  if (filter.escalated !== undefined) params.set('escalated', String(filter.escalated));
  if (filter.appealsOnly) params.set('appealsOnly', 'true');
  const conversations: Conversation[] = [];
  for (let page = 0; page < 100; page += 1) {
    const pageParams = new URLSearchParams(params);
    const result = await apiFetch(
      `/staff/conversations?${pageParams.toString()}`,
      staffConversationsResponseSchema,
    ).catch(translateError);
    conversations.push(...result.data.map(toConversation));
    if (!result.meta.hasMore) return conversations;
    if (!result.meta.nextCursor) throw new Error('Conversation list returned no next cursor.');
    params.set('cursor', result.meta.nextCursor);
  }
  throw new Error('Conversation list exceeded the maximum page count.');
}

async function getConversation(id: ID): Promise<Conversation> {
  const result = await apiFetch(
    `/staff/conversations/${encodeURIComponent(id)}`,
    staffConversationResponseSchema,
  ).catch(translateError);
  return toConversation(result.data);
}

async function listTeam(viewer: AdminViewer): Promise<Agent[]> {
  const result = await apiFetch('/staff/team', staffTeamResponseSchema).catch(translateError);
  const side = viewer.side === 'ecomdy' ? 'ECOMDY' : 'PARTNER';
  const partnerId = viewer.side === 'partner' ? viewer.partnerId : null;
  if (result.data.some((member) => member.side !== side || member.partnerId !== partnerId))
    throw new Error('The team response does not match the current team scope.');
  return result.data.map(toAgent);
}

async function listProducts(): Promise<Product[]> {
  const conversations = await listConversations({ side: 'ecomdy', agentId: '' });
  const products = new Map<ID, Product>();
  for (const conversation of conversations) {
    if (!conversation.productId) continue;
    products.set(conversation.productId, {
      id: conversation.productId,
      name: conversation.productName ?? 'Product',
    });
  }
  return [...products.values()];
}

async function listPartners(): Promise<Partner[]> {
  const conversations = await listConversations({ side: 'ecomdy', agentId: '' });
  const partners = new Map<ID, Partner>();
  for (const conversation of conversations) {
    if (!conversation.partnerId) continue;
    const partner = partners.get(conversation.partnerId) ?? {
      id: conversation.partnerId,
      name: conversation.partnerName ?? 'Partner',
      productIds: [],
    };
    if (
      conversation.productId &&
      !partner.productIds.includes(conversation.productId)
    )
      partner.productIds.push(conversation.productId);
    partners.set(conversation.partnerId, partner);
  }
  return [...partners.values()];
}

async function listInternalNotes(_viewer: AdminViewer, id: ID): Promise<InternalNote[]> {
  const result = await apiFetch(
    `/staff/conversations/${encodeURIComponent(id)}/notes`,
    staffInternalNotesResponseSchema,
  ).catch(translateError);
  return result.data.map((note) => ({
    id: note.id,
    conversationId: note.conversationId,
    agentId: note.agentId,
    text: note.text,
    createdAt: note.createdAt,
  }));
}

async function addInternalNote(
  _viewer: AdminViewer,
  id: ID,
  text: string,
): Promise<InternalNote> {
  const result = await apiFetch(
    `/staff/conversations/${encodeURIComponent(id)}/notes`,
    staffInternalNoteResponseSchema,
    { method: 'POST', json: { text } },
  ).catch(translateError);
  return result.data;
}

const urgencyValues: Record<'urgent' | 'normal' | 'low', 'URGENT' | 'NORMAL' | 'LOW'> = {
  urgent: 'URGENT',
  normal: 'NORMAL',
  low: 'LOW',
};
const toUrgency = (urgency: 'urgent' | 'normal' | 'low') => urgencyValues[urgency];

const overrides: Partial<typeof shared> = {
  listConversations,
  listTeam,
  listAgents: async () => listTeam({ side: 'ecomdy', agentId: '' }),
  listProducts,
  listPartners,
  getConversation: (id) => getConversation(id),
  getConversationForAdmin: (_viewer, id) => getConversation(id),
  listInternalNotes,
  addInternalNote,
  assign: async (_viewer, conversationId, agentId, reason) => {
    const result = await apiFetch(
      `/staff/conversations/${encodeURIComponent(conversationId)}/assignee`,
      staffConversationResponseSchema,
      { method: 'PUT', json: { assigneeId: agentId, ...(reason ? { reason } : {}) } },
    ).catch(translateError);
    return toConversation(result.data);
  },
  changeUrgency: async (_viewer, conversationId, urgency) => {
    const result = await apiFetch(
      `/staff/conversations/${encodeURIComponent(conversationId)}/urgency`,
      staffConversationResponseSchema,
      { method: 'PUT', json: { urgency: toUrgency(urgency) } },
    ).catch(translateError);
    return toConversation(result.data);
  },
  sendTeamReply: async (_viewer, conversationId, text, solve = false) => {
    const result = await apiFetch(
      `/staff/conversations/${encodeURIComponent(conversationId)}/replies`,
      staffConversationResponseSchema,
      { method: 'POST', json: { text, solve } },
    ).catch(translateError);
    return toConversation(result.data);
  },
  resolveConversation: async (_viewer, conversationId) => {
    const result = await apiFetch(
      `/staff/conversations/${encodeURIComponent(conversationId)}/resolutions`,
      staffConversationResponseSchema,
      { method: 'POST', json: {} },
    ).catch(translateError);
    return toConversation(result.data);
  },
  undoResolveConversation: async (_viewer, conversationId) => {
    const result = await apiFetch(
      `/staff/conversations/${encodeURIComponent(conversationId)}/resolutions/undo`,
      staffConversationResponseSchema,
      { method: 'POST', json: {} },
    ).catch(translateError);
    return toConversation(result.data);
  },
  askForMoreInfo: async (_viewer, conversationId, question) => {
    const result = await apiFetch(
      `/staff/conversations/${encodeURIComponent(conversationId)}/info-requests`,
      staffConversationResponseSchema,
      { method: 'POST', json: { text: question } },
    ).catch(translateError);
    return toConversation(result.data);
  },
  escalateToEcomdy: async (_viewer, conversationId, reason) => {
    const result = await apiFetch(
      `/staff/conversations/${encodeURIComponent(conversationId)}/escalations`,
      staffConversationResponseSchema,
      { method: 'POST', json: { text: reason } },
    ).catch(translateError);
    return toConversation(result.data);
  },
  sendBackToPartner: async (_viewer, conversationId, note) => {
    const result = await apiFetch(
      `/staff/conversations/${encodeURIComponent(conversationId)}/send-backs`,
      staffConversationResponseSchema,
      { method: 'POST', json: { text: note } },
    ).catch(translateError);
    return toConversation(result.data);
  },
};

export const api: typeof shared = new Proxy(shared, {
  get(target, key, receiver) {
    if (typeof key === 'string' && key in overrides)
      return overrides[key as keyof typeof overrides];
    return Reflect.get(target, key, receiver);
  },
});
