import { createHash } from 'node:crypto';
import type {
  ConversationEntry,
  ConversationStatus,
  HandledBy,
  IssueType,
} from '@ecomdy/contracts';
import type { AnyBulkWriteOperation, Collection, Db, Document, Filter } from 'mongodb';
import { ObjectId } from 'mongodb';
import { BOT_ANSWERS, type BotAnswerDoc } from '../modules/chatbot/documents';
import {
  CONVERSATIONS,
  MESSAGES,
  type ConversationDoc,
  type MessageDoc,
} from '../modules/conversations/documents';
import { SAVED_REPLIES, type SavedReplyDoc } from '../modules/saved-replies/documents';
import { URGENCY_RULES, type UrgencyRuleDoc } from '../modules/chatbot/urgency-rule-documents';
import { TEAM_SETTINGS, type TeamSettingsDoc } from '../modules/team-settings/documents';
import {
  ACCOUNT_BLOCKS,
  APPEALS,
  type AccountBlockDoc,
  type AppealDoc,
} from '../modules/appeals/documents';
import { adminSeedData } from './admin.data';
import { teamSettingsSeedData, urgencyRuleSeedData } from './admin-settings';
import { seedStaffUsers } from './staff-users';

type SourceConversation = (typeof adminSeedData.conversations)[number];
type SourceIssueType = NonNullable<SourceConversation['issueType']>;
type SourceStatus = SourceConversation['status'];
type SourceEntry = SourceConversation['entry'];
type SourceHandledBy = SourceConversation['handledBy'];
type SourceMessageFrom = SourceConversation['messages'][number]['from'];
type SourceScope = { side: 'ecomdy' } | { side: 'partner'; partnerId: string };

const issueTypes: Record<SourceIssueType, IssueType> = {
  payment: 'PAYMENT',
  ad_account: 'AD_ACCOUNT',
  account_blocked: 'ACCOUNT_BLOCKED',
  general: 'GENERAL',
  pre_sales: 'PRE_SALES',
};
const statuses: Record<SourceStatus, ConversationStatus> = {
  bot_answering: 'BOT_ANSWERING',
  waiting_for_team: 'WAITING_FOR_TEAM',
  team_replied: 'TEAM_REPLIED',
  waiting_for_customer: 'WAITING_FOR_CUSTOMER',
  solved: 'SOLVED',
  closed: 'CLOSED',
};
const entries: Record<SourceEntry, ConversationEntry> = {
  product_chat: 'PRODUCT_CHAT',
  website: 'WEBSITE',
};
const handledByValues: Record<SourceHandledBy, HandledBy> = {
  partner: 'PARTNER',
  ecomdy: 'ECOMDY',
};
const messageFromValues: Record<SourceMessageFrom, MessageDoc['from']> = {
  bot: 'BOT',
  customer: 'CUSTOMER',
  team: 'TEAM',
};

function stableObjectId(namespace: string, value: string): ObjectId {
  const hex = createHash('sha256').update(`${namespace}:${value}`).digest('hex').slice(0, 24);
  return new ObjectId(hex);
}

function ecomdyAssigneeId(agentId: string): ObjectId {
  const email = agentId === 'a-linh' ? 'admin@ecomdy.local' : 'agent@ecomdy.local';
  return stableObjectId('staff-user', email);
}

function sourceDate(value: string): Date {
  return new Date(value);
}

function partnerIdFor(scope: SourceScope): ObjectId | null {
  return scope.side === 'partner' ? stableObjectId('partner', scope.partnerId) : null;
}

const productNames: Record<string, string> = {
  'p-wl': 'White Label',
  'p-tta': 'Ads account',
  'p-topup': 'Top-up',
  'p-ads': 'Ads account',
  'p-billing': 'Billing',
  'p-ads-manager': 'Ads Manager',
  'p-media': 'Ecomdy Media',
  'p-ecomdy-billing': 'Billing',
  'p-nova-billing': 'Billing',
  'p-nova-topup': 'Top-up',
  'p-nova-ads': 'Ads account',
};
const partnerNames: Record<string, string> = {
  'pt-bright': 'Brightway Ads',
  'pt-nova': 'Nova Growth',
};

async function insertMissing<T extends Document & { seedKey: string | null }>(
  collection: Collection<T>,
  documents: T[],
): Promise<number> {
  const operations: AnyBulkWriteOperation<T>[] = documents.map((document) => {
    if (document.seedKey === null) throw new Error('Seed records require a stable seed key.');
    const filter: Filter<T> = { seedKey: document.seedKey } as Filter<T>;
    return {
      updateOne: {
        filter,
        update: { $setOnInsert: document },
        upsert: true,
      },
    };
  });
  const result = await collection.bulkWrite(operations, { ordered: true });
  return result.upsertedCount;
}

export async function seedAdmin(db: Db): Promise<{
  conversations: number;
  messages: number;
  savedReplies: number;
  botAnswers: number;
  urgencyRules: number;
  teamSettings: number;
  accountBlocks: number;
  appeals: number;
  staffUsers: number;
}> {
  const conversations: ConversationDoc[] = adminSeedData.conversations.map((source) => ({
    _id: stableObjectId('conversation', source.id),
    seedKey: `kelly:${source.id}`,
    title: source.title ?? null,
    summary: source.summary ?? null,
    customer: {
      ...source.customer,
      productIds: source.customer.productIds.map((id) => stableObjectId('product', id)),
    },
    productId: source.productId ? stableObjectId('product', source.productId) : null,
    productName: source.productId ? productNames[source.productId] ?? null : null,
    partnerId: source.partnerId ? stableObjectId('partner', source.partnerId) : null,
    partnerName: source.partnerId ? partnerNames[source.partnerId] ?? null : null,
    handledBy: handledByValues[source.handledBy],
    urgency:
      source.issueType === 'payment' || source.issueType === 'account_blocked'
        ? 'URGENT'
        : source.issueType === 'general' || source.issueType === 'pre_sales'
          ? 'LOW'
          : 'NORMAL',
    replyTimeHours:
      source.issueType === 'payment' || source.issueType === 'account_blocked'
        ? 1
        : source.issueType === 'general' || source.issueType === 'pre_sales'
          ? 24
          : 4,
    escalation: source.escalation
      ? {
          state: source.escalation.state === 'escalated' ? 'ESCALATED' : 'SENT_BACK',
          note: source.escalation.note,
          agentId: stableObjectId('agent', source.escalation.agentId),
          at: sourceDate(source.escalation.at),
        }
      : null,
    entry: entries[source.entry],
    issueType: source.issueType === null ? null : issueTypes[source.issueType],
    status: statuses[source.status],
    assigneeId: source.assigneeId
      ? source.handledBy === 'ecomdy'
        ? ecomdyAssigneeId(source.assigneeId)
        : stableObjectId('agent', source.assigneeId)
      : source.handledBy === 'ecomdy'
        ? ecomdyAssigneeId('a-minh')
        : null,
    appealId: source.appealId ? stableObjectId('appeal', source.appealId) : null,
    createdAt: sourceDate(source.createdAt),
    updatedAt: sourceDate(source.updatedAt),
  }));
  const messages: MessageDoc[] = adminSeedData.conversations.flatMap((conversation) =>
    conversation.messages.map((source) => ({
      _id: stableObjectId('message', source.id),
      seedKey: `kelly:${source.id}`,
      conversationId: stableObjectId('conversation', source.conversationId),
      from: messageFromValues[source.from],
      visibility: 'PUBLIC',
      text: source.text,
      sentAt: sourceDate(source.sentAt),
      ...(source.agentId ? { agentId: stableObjectId('agent', source.agentId) } : {}),
      ...(source.articleIds ? { articleIds: source.articleIds } : {}),
    })),
  );
  const savedReplies: SavedReplyDoc[] = adminSeedData.savedReplies.map((source) => ({
    _id: stableObjectId('saved-reply', source.id),
    seedKey: `kelly:${source.id}`,
    partnerId: partnerIdFor(source.scope),
    title: source.title,
    body: source.body,
    issueType: source.issueType === null ? null : issueTypes[source.issueType],
    updatedAt: sourceDate(source.updatedAt),
  }));
  const botAnswers: BotAnswerDoc[] = adminSeedData.botAnswers.map((source) => ({
    _id: stableObjectId('bot-answer', source.id),
    seedKey: `kelly:${source.id}`,
    partnerId: partnerIdFor(source.scope),
    productId: source.productId ? stableObjectId('product', source.productId) : null,
    question: source.question,
    alsoMatches: source.alsoMatches,
    answer: source.answer,
    articleIds: source.articleIds,
    issueType: source.issueType === null ? null : issueTypes[source.issueType],
    active: source.active,
    timesUsed: source.timesUsed,
    updatedAt: sourceDate(source.updatedAt),
    fromConversationId: source.fromConversationId
      ? stableObjectId('conversation', source.fromConversationId)
      : null,
    lastUsedAt: source.lastUsedAt ? sourceDate(source.lastUsedAt) : null,
    technical: source.technical ?? false,
  }));
  const urgencyRules: UrgencyRuleDoc[] = [
    { key: 'ecomdy', partnerId: null },
    { key: 'pt-bright', partnerId: stableObjectId('partner', 'pt-bright') },
    { key: 'pt-nova', partnerId: stableObjectId('partner', 'pt-nova') },
  ].flatMap(({ key, partnerId }) =>
    urgencyRuleSeedData.map((source) => ({
      _id: stableObjectId('urgency-rule', `${key}:${source.id}`),
      seedKey: `kelly:${key}:${source.id}`,
      partnerId,
      category: source.category,
      text: source.text,
      urgency: source.urgency,
      examples: [...source.examples],
      updatedAt: new Date('2026-12-01T00:00:00.000Z'),
    })),
  );
  const teamSettings: TeamSettingsDoc[] = teamSettingsSeedData.map((source) => ({
    _id: stableObjectId('team-settings', source.seedKey),
    seedKey: source.seedKey,
    side: source.scope === 'ecomdy' ? 'ECOMDY' : 'PARTNER',
    partnerId: source.partnerId === null ? null : stableObjectId('partner', source.partnerId),
    replyHours: source.replyHours,
    rules: source.rules,
    chatbot: source.chatbot,
    version: 1,
    updatedAt: new Date('2026-12-01T00:00:00.000Z'),
  }));
  const appealSources = adminSeedData.conversations.filter(
    (source) => source.appealId && source.customer.accountId && source.productId,
  );
  const accountBlocks: AccountBlockDoc[] = appealSources.map((source) => ({
    _id: stableObjectId('account-block', source.id),
    seedKey: `kelly:${source.id}`,
    productId: stableObjectId('product', source.productId!),
    partnerId: source.partnerId ? stableObjectId('partner', source.partnerId) : null,
    customerEmail: source.customer.email,
    accountId: source.customer.accountId!,
    reason: source.summary ?? 'Account blocked; identity or payment details need review.',
    blockedBy: source.handledBy === 'ecomdy' ? 'ECOMDY' : 'PARTNER',
    blockedByAgentId: source.assigneeId
      ? source.handledBy === 'ecomdy'
        ? ecomdyAssigneeId(source.assigneeId)
        : stableObjectId('agent', source.assigneeId)
      : null,
    blockedAt: sourceDate(source.createdAt),
    appealDeadline: null,
  }));
  const appeals: AppealDoc[] = appealSources.map((source) => ({
    _id: stableObjectId('appeal', source.appealId!),
    seedKey: `kelly:${source.appealId}`,
    blockId: stableObjectId('account-block', source.id),
    conversationId: stableObjectId('conversation', source.id),
    partnerId: source.partnerId ? stableObjectId('partner', source.partnerId) : null,
    blockedBy: source.handledBy === 'ecomdy' ? 'ECOMDY' : 'PARTNER',
    explanation: source.summary ?? 'The customer requests a review of the account block.',
    proof: [],
    status: 'SENT',
    decisionReason: null,
    decidedBy: null,
    sentAt: sourceDate(source.createdAt),
    decidedAt: null,
  }));

  const [
    conversationCount,
    messageCount,
    savedReplyCount,
    botAnswerCount,
    urgencyRuleCount,
    teamSettingsCount,
    accountBlocksCount,
    appealsCount,
    staffUsers,
  ] =
    await Promise.all([
      insertMissing(db.collection<ConversationDoc>(CONVERSATIONS), conversations),
      insertMissing(db.collection<MessageDoc>(MESSAGES), messages),
      insertMissing(db.collection<SavedReplyDoc>(SAVED_REPLIES), savedReplies),
      insertMissing(db.collection<BotAnswerDoc>(BOT_ANSWERS), botAnswers),
      insertMissing(db.collection<UrgencyRuleDoc>(URGENCY_RULES), urgencyRules),
      insertMissing(db.collection<TeamSettingsDoc>(TEAM_SETTINGS), teamSettings),
      insertMissing(db.collection<AccountBlockDoc>(ACCOUNT_BLOCKS), accountBlocks),
      insertMissing(db.collection<AppealDoc>(APPEALS), appeals),
      seedStaffUsers(db),
    ]);
  return {
    conversations: conversationCount,
    messages: messageCount,
    savedReplies: savedReplyCount,
    botAnswers: botAnswerCount,
    urgencyRules: urgencyRuleCount,
    teamSettings: teamSettingsCount,
    accountBlocks: accountBlocksCount,
    appeals: appealsCount,
    staffUsers,
  };
}

export function isLocalhostMongoUri(uri: string): boolean {
  const authority = /^mongodb:\/\/([^/?#]+)/i.exec(uri)?.[1];
  if (!authority) return false;
  const hostList = authority.slice(authority.lastIndexOf('@') + 1);
  const hosts = hostList.split(',').map((hostPort) => {
    if (hostPort.startsWith('[')) {
      const closingBracket = hostPort.indexOf(']');
      return closingBracket > 0 ? hostPort.slice(1, closingBracket).toLowerCase() : '';
    }
    const portSeparator = hostPort.lastIndexOf(':');
    return (portSeparator === -1 ? hostPort : hostPort.slice(0, portSeparator)).toLowerCase();
  });
  return (
    hosts.length > 0 &&
    hosts.every(
      (host) =>
        host === 'localhost' ||
        host === '::1' ||
        host === '::ffff:127.0.0.1' ||
        (host.startsWith('127.') &&
          host.split('.').length === 4 &&
          host.split('.').every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255)),
    )
  );
}
