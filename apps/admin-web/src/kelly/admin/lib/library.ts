/**
 * A5 Chatbot knowledge: the rules behind the page, kept out of the components.
 *
 * Category is the main filter (tabs: All, Payment, Balance, Accounts, Ads, Other). The kind of item is the
 * Type dropdown (Chatbot answers, Technical answers, Saved replies, Most asked):
 *
 * - Chatbot answers  = this team's own answers: what the bot tells customers. Add, edit, turn off.
 * - Technical answers = Ecomdy answers marked technical: product facts every partner sees read only
 *   ("From the dev team"). Ecomdy writes and edits them (here, or from Common issues); turned off = hidden from partners.
 *   Ecomdy's other answers are its own chatbot answers, which partners never see.
 * - Saved replies     = the "/" replies in the reply box. Staff only; customers never see them directly.
 * - Most asked        = this team's customers' top questions this month, and whether the bot answers them.
 */
import { api } from './adminApi';
import type {
  AdminViewer,
  BotAnswer,
  ID,
  IssueType,
  MostAskedItem,
  Product,
  SavedReply,
} from '@/kelly/shared/types';
import { isShownProduct, type Category } from './catalog';
import { changed } from './version';
import { getSideStats, type SupportStats } from './requestInfo';

export type { Category } from './catalog';
export type LibraryTabId = 'chatbot' | 'technical' | 'saved' | 'most-asked';

/** The Type dropdown (in the address as ?tab=, so older links still work). */
export const libraryTabs: {
  id: LibraryTabId;
  label: string;
  empty: string;
  hasProduct: boolean;
}[] = [
  {
    id: 'chatbot',
    label: 'Chatbot answers',
    empty: 'No chatbot answers yet. Add one with New answer.',
    hasProduct: true,
  },
  {
    id: 'technical',
    label: 'Technical answers',
    empty: "The dev team hasn't shared any answers yet.",
    hasProduct: true,
  },
  {
    id: 'saved',
    label: 'Saved replies',
    empty: 'No saved replies yet. Add one, then type / in a reply to use it.',
    hasProduct: false,
  },
  {
    id: 'most-asked',
    label: 'Most asked',
    empty: 'No questions from your customers this month.',
    hasProduct: true,
  },
];

export const isLibraryTab = (v: string | null): v is LibraryTabId =>
  libraryTabs.some((t) => t.id === v);

// ---------- Categories (the main filter) ----------
// Payment = charges, cards, refunds, invoices · Balance = top-ups and the balance
// Accounts = ad account setup, access, review, settings · Ads = ads running or stopping · Other = everything else.
export type CategoryTab = 'all' | Category;

export const categoryTabs: { id: CategoryTab; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'payment', label: 'Payment' },
  { id: 'balance', label: 'Balance' },
  { id: 'accounts', label: 'Accounts' },
  { id: 'ads', label: 'Ads' },
  { id: 'other', label: 'Other' },
];
export const isCategoryTab = (v: string | null): v is CategoryTab =>
  categoryTabs.some((t) => t.id === v);

/**
 * A category for every item in the sample data (admin only: the items themselves live in src/shared, Kelly's).
 * Chatbot + technical answers (ba-*), saved replies (sr-*), most asked (ma-*).
 */
const sampleCategory: Record<ID, Category> = {
  'ba-1': 'balance',
  'ba-2': 'accounts',
  'ba-3': 'other',
  'ba-5': 'balance',
  'ba-6': 'payment',
  'ba-7': 'accounts',
  'ba-8': 'balance',
  'ba-9': 'accounts',
  // Extra answers (below), so the category counts differ. Chatbot answers per category (All = the sum):
  // Brightway: Payment 3, Balance 2, Accounts 2, Ads 4, Other 1 (= 12). Ecomdy: Payment 3, Balance 2, Accounts 3, Ads 4, Other 2 (= 14).
  'ba-21': 'payment',
  'ba-22': 'accounts',
  'ba-23': 'ads',
  'ba-24': 'ads',
  'ba-26': 'payment',
  'ba-27': 'ads',
  'ba-28': 'ads',
  'ba-31': 'payment',
  'ba-32': 'payment',
  'ba-33': 'balance',
  'ba-34': 'accounts',
  'ba-35': 'ads',
  'ba-36': 'ads',
  'ba-37': 'other',
  'ba-38': 'other',
  'ba-39': 'payment',
  'ba-40': 'accounts',
  'ba-41': 'ads',
  'ba-42': 'ads',
  'sr-1': 'payment',
  'sr-2': 'balance',
  'sr-3': 'accounts',
  'sr-4': 'accounts',
  'sr-5': 'payment',
  'sr-6': 'accounts',
  'ma-1': 'balance',
  'ma-2': 'payment',
  'ma-3': 'accounts',
  'ma-4': 'accounts',
  'ma-5': 'balance',
  'ma-6': 'payment',
  'ma-7': 'payment',
  'ma-8': 'ads',
  'ma-9': 'accounts',
  'ma-10': 'balance',
};

/**
 * An item's category: from the list above, else guessed for items added in the app
 * (top-up / balance words → Balance, then by topic: payment → Payment, ad account or block → Accounts).
 */
export function categoryOf(
  id: ID,
  issueType: IssueType | null | undefined,
  ...texts: (string | null | undefined)[]
): Category {
  if (sampleCategory[id]) return sampleCategory[id];
  if (/top.?up|balance/i.test(texts.filter(Boolean).join(' '))) return 'balance';
  if (issueType === 'payment') return 'payment';
  if (issueType === 'ad_account' || issueType === 'account_blocked') return 'accounts';
  return 'other';
}

export const TECHNICAL_LABEL = 'From the dev team';
/** "Not used this week": the same 7 days the urgency rules count ("Used 3 times this week"). */
export const NOT_USED_DAYS = 7;

/** Shared by the dev team (read only), not written by this team. */
export const isTechnical = (b: BotAnswer) => b.scope.side === 'ecomdy' && b.technical === true;
/** Ecomdy writes technical answers, so only Ecomdy can change them. */
export const canEditTechnical = (viewer: AdminViewer) => viewer.side === 'ecomdy';

/** "Not used this week": the bot hasn't used it in 7+ days (or never, if it's older than that). */
export function notUsedThisWeek(b: BotAnswer, now: Date = new Date()): boolean {
  const since = b.lastUsedAt ?? b.updatedAt; // never used: count from when it was written
  return now.getTime() - new Date(since).getTime() >= NOT_USED_DAYS * 86400_000;
}

/** Product name, "All products" when an answer isn't tied to one, "—" for a product we don't show. */
export function productLabel(products: Product[], id: ID | null | undefined): string {
  if (!id) return 'All products';
  const p = products.find((x) => x.id === id);
  return p && isShownProduct(p) ? p.name : '—';
}

/** An answer with no product applies to every product, so it stays in a product filter. */
export const matchesProduct = (productId: ID | null | undefined, filter: string) =>
  !filter || !productId || productId === filter;

export function matchesSearch(q: string, ...texts: (string | null | undefined)[]): boolean {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hay = texts.filter(Boolean).join(' ').toLowerCase();
  return words.every((w) => hay.includes(w));
}

export const issueLabel: Record<IssueType, string> = {
  payment: 'Payment',
  ad_account: 'Ad account',
  account_blocked: 'Account blocked',
  general: 'General',
  pre_sales: 'Before buying',
};

/** "20 Nov", like the other admin pages (working clock, UTC+7). */
export const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'Asia/Ho_Chi_Minh',
  });

export const withSampleAnswer = (answer: BotAnswer): BotAnswer => answer;

export const withSampleQuestion = (item: MostAskedItem): MostAskedItem => item;

// ---------- Chatbot stats (the grey strip on Answers) ----------
/** This side's chatbot this month: rating + customers helped (lib/requestInfo). */
export const chatbotStats = (viewer: AdminViewer): SupportStats | null =>
  getSideStats(viewer.side === 'ecomdy' ? 'ecomdy' : viewer.partnerId)?.chatbot ?? null;

// ---------- Saving ----------
// The api's create/update types don't list the new optional fields (productId, fromConversationId) yet,
// but it stores every field it's given. These wrappers pass them on without editing Kelly's api.

export interface AnswerInput {
  question: string;
  alsoMatches: string[];
  answer: string;
  productId: ID | null;
  issueType: IssueType | null;
  active: boolean;
}

type CreateInput = Parameters<typeof api.createBotAnswer>[1];
type UpdatePatch = Parameters<typeof api.updateBotAnswer>[2];

/**
 * Answers added from Common issues (Ecomdy only): the "From Common issues" tag. Kept here because the shared
 * BotAnswer type has no field for it. They're plain answers in Ecomdy's own Chatbot knowledge: partners never see them.
 */
export const isFromCommonIssues = (_answer: BotAnswer) => false;

export const library = {
  /** technical: Ecomdy only. fromCommonIssues: Ecomdy only, an answer for Ecomdy's own chatbot (tagged "From Common issues"). */
  async createAnswer(
    viewer: AdminViewer,
    input: Omit<AnswerInput, 'active'> & {
      fromConversationId?: ID;
      fromMostAskedId?: ID;
      technical?: boolean;
      fromCommonIssues?: boolean;
    },
  ): Promise<BotAnswer> {
    const { productId, fromConversationId, technical, fromCommonIssues: fromCI, ...rest } = input;
    const body: CreateInput & Pick<BotAnswer, 'productId' | 'fromConversationId' | 'technical'> = {
      ...rest,
      articleIds: [],
      productId,
      fromConversationId: fromConversationId ?? null,
      ...(technical && viewer.side === 'ecomdy' ? { technical: true } : {}),
    };
    const b = await api.createBotAnswer(viewer, body);
    void fromCI;
    changed();
    return b;
  },
  async updateAnswer(viewer: AdminViewer, id: ID, input: AnswerInput): Promise<BotAnswer> {
    const patch: UpdatePatch & Pick<BotAnswer, 'productId'> = input;
    const b = await api.updateBotAnswer(viewer, id, patch);
    changed();
    return b;
  },
  async setActive(viewer: AdminViewer, id: ID, active: boolean): Promise<BotAnswer> {
    const b = await api.updateBotAnswer(viewer, id, { active });
    changed();
    return b;
  },
  async createReply(
    viewer: AdminViewer,
    input: Pick<SavedReply, 'title' | 'body' | 'issueType'>,
  ): Promise<SavedReply> {
    const r = await api.createSavedReply(viewer, input);
    changed(); // the "/" menu in Request detail reads saved replies on load
    return r;
  },
  async updateReply(
    viewer: AdminViewer,
    id: ID,
    input: Pick<SavedReply, 'title' | 'body' | 'issueType'>,
  ): Promise<SavedReply> {
    const r = await api.updateSavedReply(viewer, id, input);
    changed();
    return r;
  },
};
