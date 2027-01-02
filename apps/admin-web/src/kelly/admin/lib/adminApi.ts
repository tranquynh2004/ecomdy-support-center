import {
  staffBotAnswerMutationResponseSchema,
  staffBotAnswersResponseSchema,
  staffDeleteResultSchema,
  staffSavedReplyMutationResponseSchema,
  staffSavedRepliesResponseSchema,
  staffConversationResponseSchema,
  staffConversationsResponseSchema,
  staffInternalNoteResponseSchema,
  staffInternalNotesResponseSchema,
  staffTeamResponseSchema,
  staffTeamSettingsResponseSchema,
  staffUrgencyRuleResponseSchema,
  staffUrgencyRulesResponseSchema,
  type StaffBotAnswerInput,
  type StaffBotAnswerPatch,
  type StaffBotAnswer,
  type StaffSavedReply,
  type StaffSavedReplyInput,
  type StaffUrgencyRule,
  type StaffTeamSettings,
  type StaffTeamSettingsPatch,
  type StaffUrgencyRuleInput,
  type StaffConversationDetail,
  type StaffConversationMessage,
  type StaffConversationSummary,
  type StaffAppeal,
  type StaffAccountBlock,
  type StaffAppealsQuery,
  staffAppealsResponseSchema,
  staffAppealResponseSchema,
  staffAppealDecisionResponseSchema,
  staffActivityResponseSchema,
  staffCommonIssuesResponseSchema,
  staffMostAskedResponseSchema,
  staffNotificationsResponseSchema,
  staffNotificationReadResponseSchema,
  type StaffNotification,
  type CommonIssuesPeriod,
  type StaffCommonIssue,
  type StaffMostAskedItem,
} from '@ecomdy/contracts';
import { ApiError, apiFetch } from '@/lib/api-client';
import { NotAllowedError, NotFoundError } from '@/kelly/shared/api/helpers';
export { canAct, NotAllowedError, NotFoundError } from '@/kelly/shared/api/helpers';
import type {
  AdminViewer,
  Agent,
  Conversation,
  ConversationStatus,
  BotAnswer,
  ID,
  InternalNote,
  IssueType,
  Partner,
  Product,
  SavedReply,
  MostAskedItem,
  ReplyTimeTarget,
  Appeal,
  AccountBlock,
} from '@/kelly/shared/types';
import type { UrgencyRule } from './urgency-rule-types';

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
const issueTypeToKelly: Record<NonNullable<StaffBotAnswerInput['issueType']>, IssueType> = {
  PAYMENT: 'payment',
  AD_ACCOUNT: 'ad_account',
  ACCOUNT_BLOCKED: 'account_blocked',
  GENERAL: 'general',
  PRE_SALES: 'pre_sales',
};
const issueTypeToApi: Record<IssueType, NonNullable<StaffBotAnswerInput['issueType']>> = {
  payment: 'PAYMENT',
  ad_account: 'AD_ACCOUNT',
  account_blocked: 'ACCOUNT_BLOCKED',
  general: 'GENERAL',
  pre_sales: 'PRE_SALES',
};

function toConversation(raw: StaffConversationDetail | StaffConversationSummary): Conversation {
  const messages =
    'messages' in raw
      ? raw.messages
      : raw.searchText
        ? [
            {
              id: `search:${raw.id}`,
              conversationId: raw.id,
              from: 'CUSTOMER' as const,
              text: raw.searchText,
              sentAt: raw.updatedAt,
            },
          ]
        : [];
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
    customerResolvedAt: raw.customerResolvedAt ?? null,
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
  if (error instanceof ApiError && error.status === 404) throw new NotFoundError(error.message);
  if (error instanceof ApiError && error.status === 403) throw new NotAllowedError(error.message);
  throw error;
}

async function listConversations(
  _viewer: AdminViewer,
  filter: {
    status?: ConversationStatus[];
    assigneeId?: ID | null;
    productId?: ID;
    partnerId?: ID;
    handledBy?: 'partner' | 'ecomdy';
    escalated?: boolean;
    appealsOnly?: boolean;
  } = {},
): Promise<Conversation[]> {
  if (filter.appealsOnly) {
    const conversations: Conversation[] = [];
    const params = new URLSearchParams({ limit: '100' });
    for (let page = 0; page < 100; page += 1) {
      const result = await apiFetch(
        `/staff/appeals?${params.toString()}`,
        staffAppealsResponseSchema,
      ).catch(translateError);
      conversations.push(...result.data.map((item) => toConversation(item.conversation)));
      if (!result.meta.hasMore) return conversations;
      if (!result.meta.nextCursor) throw new Error('Appeal list returned no next cursor.');
      params.set('cursor', result.meta.nextCursor);
    }
    throw new Error('Appeal list exceeded the maximum page count.');
  }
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
    if (conversation.productId && !partner.productIds.includes(conversation.productId))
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

async function addInternalNote(_viewer: AdminViewer, id: ID, text: string): Promise<InternalNote> {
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

function toBotAnswer(answer: StaffBotAnswer, viewer: AdminViewer): BotAnswer {
  const isSharedTechnical = viewer.side === 'partner' && answer.technical;
  return {
    id: answer.id,
    scope: isSharedTechnical
      ? { side: 'ecomdy' }
      : viewer.side === 'ecomdy'
        ? { side: 'ecomdy' }
        : { side: 'partner', partnerId: viewer.partnerId },
    question: answer.question,
    alsoMatches: answer.alsoMatches,
    answer: answer.answer,
    articleIds: answer.articleIds,
    issueType: answer.issueType ? issueTypeToKelly[answer.issueType] : null,
    active: answer.active,
    timesUsed: answer.timesUsed,
    updatedAt: answer.updatedAt,
    productId: answer.productId,
    ...(answer.fromConversationId ? { fromConversationId: answer.fromConversationId } : {}),
    ...(answer.lastUsedAt ? { lastUsedAt: answer.lastUsedAt } : {}),
    technical: answer.technical,
  };
}

function toSavedReply(reply: StaffSavedReply, viewer: AdminViewer): SavedReply {
  return {
    id: reply.id,
    scope:
      viewer.side === 'ecomdy'
        ? { side: 'ecomdy' }
        : { side: 'partner', partnerId: viewer.partnerId },
    title: reply.title,
    body: reply.body,
    issueType: reply.issueType ? issueTypeToKelly[reply.issueType] : null,
    updatedAt: reply.updatedAt,
  };
}

function toAppeal(appeal: StaffAppeal): Appeal {
  const statuses: Record<StaffAppeal['status'], Appeal['status']> = {
    SENT: 'sent',
    IN_REVIEW: 'in_review',
    UNBLOCKED: 'unblocked',
    KEPT_BLOCKED: 'kept_blocked',
  };
  return {
    id: appeal.id,
    blockId: appeal.blockId,
    conversationId: appeal.conversationId,
    explanation: appeal.explanation,
    proof: appeal.proof.map((file) => ({
      id: file.id,
      fileName: file.fileName,
      mimeType: file.mimeType,
      sizeBytes: file.sizeBytes,
      url: `data:${file.mimeType};base64,${file.contentBase64}`,
    })),
    ...(appeal.contactEmail ? { contactEmail: appeal.contactEmail } : {}),
    status: statuses[appeal.status],
    decisionReason: appeal.decisionReason,
    decidedBy: appeal.decidedBy,
    sentAt: appeal.sentAt,
    decidedAt: appeal.decidedAt,
  };
}

function toAccountBlock(block: StaffAccountBlock): AccountBlock {
  return {
    id: block.id,
    productId: block.productId,
    partnerId: block.partnerId,
    customerEmail: block.customerEmail,
    accountId: block.accountId,
    reason: block.reason,
    blockedBy: block.blockedBy === 'ECOMDY' ? 'ecomdy' : 'partner',
    ...(block.blockedByAgentId ? { blockedByAgentId: block.blockedByAgentId } : {}),
    blockedAt: block.blockedAt,
    appealDeadline: block.appealDeadline,
  };
}

const urgencyRuleIdMap = new Map<string, string>();
const urgencyRuleCache = new Map<string, UrgencyRule>();
function toKellyUrgencyRule(rule: {
  id: string;
  category: UrgencyRule['category'];
  text: string;
  urgency: UrgencyRule['urgency'];
  examples: string[];
  replyHours: number;
}): UrgencyRule {
  const uiId = rule.category === 'other' && rule.text === 'Other' ? 'ur-other' : rule.id;
  urgencyRuleIdMap.set(uiId, rule.id);
  const mapped: UrgencyRule = { ...rule, id: uiId };
  urgencyRuleCache.set(uiId, mapped);
  return mapped;
}

async function fetchTeamSettings(): Promise<StaffTeamSettings> {
  const result = await apiFetch('/staff/team-settings', staffTeamSettingsResponseSchema).catch(
    translateError,
  );
  return result.data;
}

const overrides = {
  listConversations,
  listTeam,
  listAgents: async () => {
    const result = await apiFetch('/staff/team?include=partners', staffTeamResponseSchema).catch(
      translateError,
    );
    return result.data.map(toAgent);
  },
  listProducts,
  listPartners,
  getConversation: (id: ID) => getConversation(id),
  getConversationForAdmin: (_viewer: AdminViewer, id: ID) => getConversation(id),
  listInternalNotes,
  addInternalNote,
  assign: async (_viewer: AdminViewer, conversationId: ID, agentId: ID | null, reason?: string) => {
    const result = await apiFetch(
      `/staff/conversations/${encodeURIComponent(conversationId)}/assignee`,
      staffConversationResponseSchema,
      { method: 'PUT', json: { assigneeId: agentId, ...(reason ? { reason } : {}) } },
    ).catch(translateError);
    return toConversation(result.data);
  },
  changeUrgency: async (
    _viewer: AdminViewer,
    conversationId: ID,
    urgency: 'urgent' | 'normal' | 'low',
  ) => {
    const result = await apiFetch(
      `/staff/conversations/${encodeURIComponent(conversationId)}/urgency`,
      staffConversationResponseSchema,
      { method: 'PUT', json: { urgency: toUrgency(urgency) } },
    ).catch(translateError);
    return toConversation(result.data);
  },
  sendTeamReply: async (_viewer: AdminViewer, conversationId: ID, text: string, solve = false) => {
    const result = await apiFetch(
      `/staff/conversations/${encodeURIComponent(conversationId)}/replies`,
      staffConversationResponseSchema,
      { method: 'POST', json: { text, solve } },
    ).catch(translateError);
    return toConversation(result.data);
  },
  resolveConversation: async (_viewer: AdminViewer, conversationId: ID) => {
    const result = await apiFetch(
      `/staff/conversations/${encodeURIComponent(conversationId)}/resolutions`,
      staffConversationResponseSchema,
      { method: 'POST', json: {} },
    ).catch(translateError);
    return toConversation(result.data);
  },
  undoResolveConversation: async (_viewer: AdminViewer, conversationId: ID) => {
    const result = await apiFetch(
      `/staff/conversations/${encodeURIComponent(conversationId)}/resolutions/undo`,
      staffConversationResponseSchema,
      { method: 'POST', json: {} },
    ).catch(translateError);
    return toConversation(result.data);
  },
  askForMoreInfo: async (_viewer: AdminViewer, conversationId: ID, question: string) => {
    const result = await apiFetch(
      `/staff/conversations/${encodeURIComponent(conversationId)}/info-requests`,
      staffConversationResponseSchema,
      { method: 'POST', json: { text: question } },
    ).catch(translateError);
    return toConversation(result.data);
  },
  escalateToEcomdy: async (_viewer: AdminViewer, conversationId: ID, reason: string) => {
    const result = await apiFetch(
      `/staff/conversations/${encodeURIComponent(conversationId)}/escalations`,
      staffConversationResponseSchema,
      { method: 'POST', json: { text: reason } },
    ).catch(translateError);
    return toConversation(result.data);
  },
  sendBackToPartner: async (_viewer: AdminViewer, conversationId: ID, note: string) => {
    const result = await apiFetch(
      `/staff/conversations/${encodeURIComponent(conversationId)}/send-backs`,
      staffConversationResponseSchema,
      { method: 'POST', json: { text: note } },
    ).catch(translateError);
    return toConversation(result.data);
  },
  listBotAnswers: async (viewer: AdminViewer): Promise<BotAnswer[]> => {
    const answers: BotAnswer[] = [];
    const params = new URLSearchParams({ limit: '100' });
    for (let page = 0; page < 100; page += 1) {
      const result = await apiFetch(
        `/staff/bot-answers?${params.toString()}`,
        staffBotAnswersResponseSchema,
      ).catch(translateError);
      answers.push(...result.data.map((answer) => toBotAnswer(answer, viewer)));
      if (!result.meta.hasMore) return answers;
      if (!result.meta.nextCursor) throw new Error('Bot answer list returned no next cursor.');
      params.set('cursor', result.meta.nextCursor);
    }
    throw new Error('Bot answer list exceeded the maximum page count.');
  },
  listMostAsked: async (viewer: AdminViewer): Promise<MostAskedItem[]> => {
    const result = await apiFetch(
      '/staff/most-asked?limit=100',
      staffMostAskedResponseSchema,
    ).catch(translateError);
    return result.data.map((item: StaffMostAskedItem) => ({
      ...item,
      issueType: item.issueType ? issueTypes[item.issueType] : null,
      scope:
        item.scope.side === 'ecomdy'
          ? { side: 'ecomdy' as const }
          : { side: 'partner' as const, partnerId: item.scope.partnerId },
    }));
  },
  createBotAnswer: async (
    viewer: AdminViewer,
    input: Pick<BotAnswer, 'question' | 'alsoMatches' | 'answer' | 'articleIds' | 'issueType'> &
      Partial<Pick<BotAnswer, 'productId' | 'fromConversationId' | 'technical'>>,
  ): Promise<BotAnswer> => {
    const result = await apiFetch('/staff/bot-answers', staffBotAnswerMutationResponseSchema, {
      method: 'POST',
      json: {
        question: input.question,
        alsoMatches: input.alsoMatches,
        answer: input.answer,
        articleIds: input.articleIds,
        issueType: input.issueType ? issueTypeToApi[input.issueType] : null,
        productId: input.productId ?? null,
        fromConversationId: input.fromConversationId ?? null,
        technical: input.technical ?? false,
      } satisfies StaffBotAnswerInput,
    }).catch(translateError);
    return toBotAnswer(result.data, viewer);
  },
  updateBotAnswer: async (
    viewer: AdminViewer,
    id: ID,
    input: Partial<
      Pick<
        BotAnswer,
        | 'question'
        | 'alsoMatches'
        | 'answer'
        | 'articleIds'
        | 'issueType'
        | 'active'
        | 'productId'
        | 'technical'
      >
    >,
  ): Promise<BotAnswer> => {
    const { issueType, ...fields } = input;
    const patch: StaffBotAnswerPatch = {
      ...fields,
      ...(issueType !== undefined
        ? { issueType: issueType ? issueTypeToApi[issueType] : null }
        : {}),
    };
    const result = await apiFetch(
      `/staff/bot-answers/${encodeURIComponent(id)}`,
      staffBotAnswerMutationResponseSchema,
      { method: 'PUT', json: patch },
    ).catch(translateError);
    return toBotAnswer(result.data, viewer);
  },
  deleteBotAnswer: async (_viewer: AdminViewer, id: ID): Promise<void> => {
    await apiFetch(`/staff/bot-answers/${encodeURIComponent(id)}`, staffDeleteResultSchema, {
      method: 'DELETE',
    }).catch(translateError);
  },
  listSavedReplies: async (viewer: AdminViewer): Promise<SavedReply[]> => {
    const replies: SavedReply[] = [];
    const params = new URLSearchParams({ limit: '100' });
    for (let page = 0; page < 100; page += 1) {
      const result = await apiFetch(
        `/staff/saved-replies?${params.toString()}`,
        staffSavedRepliesResponseSchema,
      ).catch(translateError);
      replies.push(...result.data.map((reply) => toSavedReply(reply, viewer)));
      if (!result.meta.hasMore) return replies;
      if (!result.meta.nextCursor) throw new Error('Saved reply list returned no next cursor.');
      params.set('cursor', result.meta.nextCursor);
    }
    throw new Error('Saved reply list exceeded the maximum page count.');
  },
  createSavedReply: async (
    viewer: AdminViewer,
    input: Pick<SavedReply, 'title' | 'body' | 'issueType'>,
  ): Promise<SavedReply> => {
    const result = await apiFetch('/staff/saved-replies', staffSavedReplyMutationResponseSchema, {
      method: 'POST',
      json: {
        ...input,
        issueType: input.issueType ? issueTypeToApi[input.issueType] : null,
      } satisfies StaffSavedReplyInput,
    }).catch(translateError);
    return toSavedReply(result.data, viewer);
  },
  updateSavedReply: async (
    viewer: AdminViewer,
    id: ID,
    input: Partial<Pick<SavedReply, 'title' | 'body' | 'issueType'>>,
  ): Promise<SavedReply> => {
    const result = await apiFetch(
      `/staff/saved-replies/${encodeURIComponent(id)}`,
      staffSavedReplyMutationResponseSchema,
      {
        method: 'PUT',
        json: {
          ...input,
          issueType: input.issueType ? issueTypeToApi[input.issueType] : null,
        },
      },
    ).catch(translateError);
    return toSavedReply(result.data, viewer);
  },
  deleteSavedReply: async (_viewer: AdminViewer, id: ID): Promise<void> => {
    await apiFetch(`/staff/saved-replies/${encodeURIComponent(id)}`, staffDeleteResultSchema, {
      method: 'DELETE',
    }).catch(translateError);
  },
  listUrgencyRules: async (): Promise<UrgencyRule[]> => {
    const records: StaffUrgencyRule[] = [];
    const params = new URLSearchParams({ limit: '100' });
    for (let page = 0; page < 100; page += 1) {
      const result = await apiFetch(
        `/staff/urgency-rules?${params.toString()}`,
        staffUrgencyRulesResponseSchema,
      ).catch(translateError);
      records.push(...result.data);
      if (!result.meta.hasMore) break;
      if (!result.meta.nextCursor) throw new Error('Urgency rule list returned no next cursor.');
      params.set('cursor', result.meta.nextCursor);
      if (page === 99) throw new Error('Urgency rule list exceeded the maximum page count.');
    }
    urgencyRuleIdMap.clear();
    urgencyRuleCache.clear();
    return records.map(toKellyUrgencyRule);
  },
  createUrgencyRule: async (
    input: Omit<UrgencyRule, 'id' | 'replyHours' | 'examples'>,
  ): Promise<UrgencyRule> => {
    const result = await apiFetch('/staff/urgency-rules', staffUrgencyRuleResponseSchema, {
      method: 'POST',
      json: { ...input, examples: [] } satisfies StaffUrgencyRuleInput,
    }).catch(translateError);
    return toKellyUrgencyRule(result.data);
  },
  updateUrgencyRule: async (
    id: string,
    input: Omit<UrgencyRule, 'id' | 'replyHours' | 'examples'>,
  ): Promise<UrgencyRule> => {
    const current = urgencyRuleCache.get(id);
    const result = await apiFetch(
      `/staff/urgency-rules/${encodeURIComponent(urgencyRuleIdMap.get(id) ?? id)}`,
      staffUrgencyRuleResponseSchema,
      {
        method: 'PUT',
        json: { ...input, examples: current?.examples ?? [] },
      },
    ).catch(translateError);
    return toKellyUrgencyRule(result.data);
  },
  deleteUrgencyRule: async (id: string): Promise<void> => {
    await apiFetch(
      `/staff/urgency-rules/${encodeURIComponent(urgencyRuleIdMap.get(id) ?? id)}`,
      staffDeleteResultSchema,
      { method: 'DELETE' },
    ).catch(translateError);
    urgencyRuleIdMap.delete(id);
    urgencyRuleCache.delete(id);
  },
  getTeamSettings: async () => {
    return fetchTeamSettings();
  },
  updateTeamSettings: async (patch: StaffTeamSettingsPatch) => {
    const result = await apiFetch('/staff/team-settings', staffTeamSettingsResponseSchema, {
      method: 'PUT',
      json: patch,
    }).catch(translateError);
    return result.data;
  },
  listReplyTimeTargets: async (viewer: AdminViewer): Promise<ReplyTimeTarget[]> => {
    const settings = await fetchTeamSettings();
    const scope =
      viewer.side === 'ecomdy'
        ? { side: 'ecomdy' as const }
        : { side: 'partner' as const, partnerId: viewer.partnerId };
    const urgencyFor: Record<IssueType, keyof StaffTeamSettings['replyHours']> = {
      payment: 'urgent',
      ad_account: 'normal',
      account_blocked: 'urgent',
      general: 'low',
      pre_sales: 'low',
    };
    return (Object.keys(urgencyFor) as IssueType[]).map((issueType) => ({
      scope,
      issueType,
      businessHours: settings.replyHours[urgencyFor[issueType]],
    }));
  },
  getAppeal: async (id: ID): Promise<Appeal> => {
    const result = await apiFetch(
      `/staff/appeals/${encodeURIComponent(id)}`,
      staffAppealResponseSchema,
    ).catch(translateError);
    return toAppeal(result.data.appeal);
  },
  getBlockForAppeal: async (_viewer: AdminViewer, id: ID): Promise<AccountBlock> => {
    const result = await apiFetch(
      `/staff/appeals/${encodeURIComponent(id)}`,
      staffAppealResponseSchema,
    ).catch(translateError);
    return toAccountBlock(result.data.block);
  },
  decideAppeal: async (
    _viewer: AdminViewer,
    id: ID,
    decision: { unblock: true; note?: string } | { unblock: false; reason: string },
  ): Promise<Appeal> => {
    const result = await apiFetch(
      `/staff/appeals/${encodeURIComponent(id)}/decision`,
      staffAppealDecisionResponseSchema,
      { method: 'POST', json: decision },
    ).catch(translateError);
    return toAppeal(result.data);
  },
  listCommonIssues: async (
    period: CommonIssuesPeriod,
  ): Promise<{
    issues: Array<Omit<StaffCommonIssue, 'issueType'> & { issueType: IssueType | null }>;
    productNames: string[];
    createdAt?: string[];
  }> => {
    const result = await apiFetch(
      `/staff/common-issues?period=${encodeURIComponent(period)}`,
      staffCommonIssuesResponseSchema,
    ).catch(translateError);
    return {
      ...result.data,
      issues: result.data.issues.map((issue) => ({
        ...issue,
        issueType: issue.issueType ? issueTypes[issue.issueType] : null,
      })),
    };
  },
  listActivity: async (limit: number) => {
    const result = await apiFetch(
      `/staff/activity?limit=${limit}`,
      staffActivityResponseSchema,
    ).catch(translateError);
    return result.data;
  },
  listNotifications: async (): Promise<StaffNotification[]> => {
    const result = await apiFetch('/staff/notifications', staffNotificationsResponseSchema).catch(
      translateError,
    );
    return result.data;
  },
  markNotificationsRead: async (keys: string[]): Promise<number> => {
    const result = await apiFetch(
      '/staff/notifications/read',
      staffNotificationReadResponseSchema,
      { method: 'POST', json: { keys } },
    ).catch(translateError);
    return result.data.updated;
  },
};

export const api = overrides;
