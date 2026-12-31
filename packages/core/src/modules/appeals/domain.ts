import type {
  CustomerAppealInput,
  StaffAppealDecision,
  StaffAppealsQuery,
  CustomerChatDetail,
  StaffConversationSummary,
} from '@ecomdy/contracts';
import type { AppealDoc, AccountBlockDoc } from '@ecomdy/database';
import type { ObjectId } from 'mongodb';
import type { Principal, Scope } from '../../shared/scope';

export interface AppealRecord {
  appeal: AppealDoc;
  block: AccountBlockDoc;
}

export interface AppealRepository {
  lookup(accountId: string): Promise<'not_found' | 'already_appealed' | 'ok'>;
  findBlockByAccountId(accountId: string): Promise<AccountBlockDoc | null>;
  findForConversation(conversationId: ObjectId): Promise<AppealRecord | null>;
  list(scope: Scope, query: StaffAppealsQuery): Promise<AppealRecord[]>;
  get(scope: Scope, id: ObjectId): Promise<AppealRecord | null>;
  create(
    block: AccountBlockDoc,
    conversationId: ObjectId,
    input: CustomerAppealInput,
    requestId?: string,
  ): Promise<AppealDoc>;
  decide(
    scope: Scope,
    id: ObjectId,
    actorId: string,
    decision: StaffAppealDecision,
    requestId?: string,
  ): Promise<AppealDoc>;
}

export interface AppealConversationPort {
  getCustomer(tokenHash: string, id: string): Promise<CustomerChatDetail>;
  getStaff(principal: Principal, id: string): Promise<StaffConversationSummary>;
  attachCustomerAppeal(
    tokenHash: string,
    conversationId: string,
    appealId: string,
    requestId?: string,
  ): Promise<void>;
  applyAppealDecision(
    principal: Principal,
    conversationId: string,
    appealId: string,
    text: string,
    requestId?: string,
  ): Promise<void>;
}
