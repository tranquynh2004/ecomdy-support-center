import { api } from './adminApi';
import type { IssueType } from '@/kelly/shared/types';

export type Period = 'week' | 'month';
export const periods: { id: Period; label: string }[] = [
  { id: 'week', label: 'This week' },
  { id: 'month', label: 'This month' },
];
export const isPeriod = (value: string | null): value is Period =>
  value === 'week' || value === 'month';

export interface Counts {
  requests: number;
  partnersAsking: number;
  botRate: number;
}

export interface CommonIssue extends Counts {
  id: string;
  topic: string;
  question: string;
  product: string;
  issueType: IssueType | null;
}

export interface CommonIssuesData {
  issues: CommonIssue[];
  productNames: string[];
}

export function loadCommonIssues(period: Period): Promise<CommonIssuesData> {
  return api.listCommonIssues(period);
}
