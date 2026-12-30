import { z } from 'zod';

export const agentSideSchema = z.enum(['ECOMDY', 'PARTNER']);
export type AgentSide = z.infer<typeof agentSideSchema>;

export const agentRoleSchema = z.enum(['ADMIN', 'AGENT']);
export type AgentRole = z.infer<typeof agentRoleSchema>;

/** INV-1: the only legal path is PENDING -> APPROVED -> CONSUMED. */
export const loginChallengeStatusSchema = z.enum([
  'PENDING',
  'APPROVED',
  'REJECTED',
  'EXPIRED',
  'CONSUMED',
]);
export type LoginChallengeStatus = z.infer<typeof loginChallengeStatusSchema>;

export const conversationStatusSchema = z.enum([
  'BOT_ANSWERING',
  'WAITING_FOR_TEAM',
  'TEAM_REPLIED',
  'WAITING_FOR_CUSTOMER',
  'SOLVED',
  'CLOSED',
]);
export type ConversationStatus = z.infer<typeof conversationStatusSchema>;

export const conversationUrgencySchema = z.enum(['LOW', 'NORMAL', 'URGENT']);
export type ConversationUrgency = z.infer<typeof conversationUrgencySchema>;

export const handledBySchema = z.enum(['PARTNER', 'ECOMDY']);
export type HandledBy = z.infer<typeof handledBySchema>;

export const issueTypeSchema = z.enum([
  'PAYMENT',
  'AD_ACCOUNT',
  'ACCOUNT_BLOCKED',
  'GENERAL',
  'PRE_SALES',
]);
export type IssueType = z.infer<typeof issueTypeSchema>;

export const conversationEntrySchema = z.enum(['PRODUCT_CHAT', 'WEBSITE']);
export type ConversationEntry = z.infer<typeof conversationEntrySchema>;

export const outboxStatusSchema = z.enum(['PENDING', 'CLAIMED', 'PUBLISHED', 'DEAD']);
export type OutboxStatus = z.infer<typeof outboxStatusSchema>;
