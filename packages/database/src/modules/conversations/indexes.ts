import type { IndexSpec } from '../../indexes';
import { CONVERSATIONS, MESSAGES } from './documents';

export const conversationIndexes: readonly IndexSpec[] = [
  {
    collection: CONVERSATIONS,
    keys: { seedKey: 1 },
    options: { name: 'seed_key_unique', unique: true },
  },
  {
    collection: MESSAGES,
    keys: { seedKey: 1 },
    options: { name: 'seed_key_unique', unique: true },
  },
  {
    collection: CONVERSATIONS,
    keys: { partnerId: 1, handledBy: 1, updatedAt: -1, _id: -1 },
    options: { name: 'scope_handled_updated' },
  },
  {
    collection: CONVERSATIONS,
    keys: { partnerId: 1, status: 1, updatedAt: -1, _id: -1 },
    options: { name: 'scope_status_updated' },
  },
  {
    collection: CONVERSATIONS,
    keys: { partnerId: 1, assigneeId: 1, updatedAt: -1, _id: -1 },
    options: { name: 'scope_assignee_updated' },
  },
  {
    collection: CONVERSATIONS,
    keys: { title: 'text', summary: 'text', 'customer.email': 'text' },
    options: {
      name: 'conversation_search',
      weights: { title: 10, summary: 5, 'customer.email': 1 },
    },
  },
  {
    collection: MESSAGES,
    keys: { conversationId: 1, sentAt: 1, _id: 1 },
    options: { name: 'conversation_sent_at' },
  },
];

export const customerHistoryIndexes: readonly IndexSpec[] = [
  {
    collection: CONVERSATIONS,
    keys: { customerTokenHash: 1, customerHiddenAt: 1, updatedAt: -1, _id: -1 },
    options: {
      name: 'customer_token_hidden_updated',
      partialFilterExpression: { customerTokenHash: { $type: 'string' } },
    },
  },
];

export const conversationWriteIndexes: readonly IndexSpec[] = [
  {
    collection: CONVERSATIONS,
    keys: { customerTokenHash: 1, updatedAt: -1, _id: -1 },
    options: {
      name: 'customer_token_updated',
      partialFilterExpression: { customerTokenHash: { $type: 'string' } },
    },
  },
  {
    collection: CONVERSATIONS,
    keys: { partnerId: 1, handledBy: 1, urgency: 1, updatedAt: -1, _id: -1 },
    options: { name: 'scope_urgency_updated' },
  },
  {
    collection: MESSAGES,
    keys: { conversationId: 1, visibility: 1, sentAt: 1, _id: 1 },
    options: { name: 'conversation_visibility_sent_at' },
  },
];
