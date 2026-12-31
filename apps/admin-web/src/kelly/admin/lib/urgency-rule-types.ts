import type { ID } from '@/kelly/shared/types';
import type { Category } from './catalog';

export type Urgency = 'urgent' | 'normal' | 'low';
export type ReplyHours = number;

export interface UrgencyRule {
  id: ID;
  category: Category;
  text: string;
  urgency: Urgency;
  replyHours: ReplyHours;
  examples?: string[];
}

export type RuleInput = Omit<UrgencyRule, 'id' | 'replyHours' | 'examples'>;
