import type {
  StaffTeamSettings,
  StaffTeamSettingsPatch,
  StaffUrgencyRuleInput,
  PaginationQuery,
} from '@ecomdy/contracts';
import type { ObjectId } from 'mongodb';
import type { Scope } from '../../shared/scope';

export interface UrgencyRuleRecord extends StaffUrgencyRuleInput {
  _id: ObjectId;
  partnerId: string | null;
  updatedAt: Date;
}

export interface TeamSettingsRepository {
  get(scope: Scope): Promise<StaffTeamSettings>;
  update(
    scope: Scope,
    patch: StaffTeamSettingsPatch,
    actorId: string,
    requestId?: string,
  ): Promise<StaffTeamSettings>;
  listUrgencyRules(scope: Scope, query: PaginationQuery): Promise<UrgencyRuleRecord[]>;
  createUrgencyRule(
    scope: Scope,
    input: StaffUrgencyRuleInput,
    actorId: string,
    requestId?: string,
  ): Promise<UrgencyRuleRecord>;
  updateUrgencyRule(
    scope: Scope,
    id: ObjectId,
    input: StaffUrgencyRuleInput,
    actorId: string,
    requestId?: string,
  ): Promise<UrgencyRuleRecord>;
  deleteUrgencyRule(
    scope: Scope,
    id: ObjectId,
    actorId: string,
    requestId?: string,
  ): Promise<void>;
}
