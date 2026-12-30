import type {
  PaginationQuery,
  StaffTeamSettingsPatch,
  StaffUrgencyRuleInput,
} from '@ecomdy/contracts';
import { ObjectId } from 'mongodb';
import { cursorPage } from '../../shared/cursor';
import { DomainError } from '../../shared/errors';
import { scopeOf, type Principal } from '../../shared/scope';
import { can } from '../identity';
import type { TeamSettingsRepository } from './domain';

export function createTeamSettingsService(repository: TeamSettingsRepository) {
  return {
    async get(principal: Principal) {
      const scope = scopeOf(principal);
      if (!can(principal, 'READ', { kind: 'team-settings', partnerId: scope.partnerId }))
        throw new DomainError('FORBIDDEN', 'Not allowed to read team settings.');
      return repository.get(scope);
    },
    async update(
      principal: Principal,
      patch: StaffTeamSettingsPatch,
      requestId?: string,
    ) {
      const scope = scopeOf(principal);
      if (
        principal.type !== 'STAFF' ||
        !can(principal, 'UPDATE', { kind: 'team-settings', partnerId: scope.partnerId })
      )
        throw new DomainError('FORBIDDEN', 'Not allowed to update team settings.');
      return repository.update(scope, patch, principal.agentId, requestId);
    },
    async listUrgencyRules(principal: Principal, query: PaginationQuery) {
      const scope = scopeOf(principal);
      if (!can(principal, 'READ', { kind: 'urgency-rule', partnerId: scope.partnerId }))
        throw new DomainError('FORBIDDEN', 'Not allowed to read urgency rules.');
      const [rules, settings] = await Promise.all([
        repository.listUrgencyRules(scope, query),
        repository.get(scope),
      ]);
      return cursorPage(rules, query.limit, (rule) => ({
          id: rule._id.toHexString(),
          category: rule.category,
          text: rule.text,
          urgency: rule.urgency,
          examples: rule.examples,
          replyHours: settings.replyHours[rule.urgency],
          updatedAt: rule.updatedAt.toISOString(),
        }));
    },
    async createUrgencyRule(
      principal: Principal,
      input: StaffUrgencyRuleInput,
      requestId?: string,
    ) {
      const scope = scopeOf(principal);
      if (
        principal.type !== 'STAFF' ||
        !can(principal, 'CREATE', { kind: 'urgency-rule', partnerId: scope.partnerId })
      )
        throw new DomainError('FORBIDDEN', 'Not allowed to create urgency rules.');
      const [rule, settings] = await Promise.all([
        repository.createUrgencyRule(scope, input, principal.agentId, requestId),
        repository.get(scope),
      ]);
      return {
        id: rule._id.toHexString(),
        category: rule.category,
        text: rule.text,
        urgency: rule.urgency,
        examples: rule.examples,
        replyHours: settings.replyHours[rule.urgency],
        updatedAt: rule.updatedAt.toISOString(),
      };
    },
    async updateUrgencyRule(
      principal: Principal,
      id: string,
      input: StaffUrgencyRuleInput,
      requestId?: string,
    ) {
      const scope = scopeOf(principal);
      if (
        principal.type !== 'STAFF' ||
        !can(principal, 'UPDATE', { kind: 'urgency-rule', partnerId: scope.partnerId })
      )
        throw new DomainError('FORBIDDEN', 'Not allowed to update urgency rules.');
      const [rule, settings] = await Promise.all([
        repository.updateUrgencyRule(
          scope,
          new ObjectId(id),
          input,
          principal.agentId,
          requestId,
        ),
        repository.get(scope),
      ]);
      return {
        id: rule._id.toHexString(),
        category: rule.category,
        text: rule.text,
        urgency: rule.urgency,
        examples: rule.examples,
        replyHours: settings.replyHours[rule.urgency],
        updatedAt: rule.updatedAt.toISOString(),
      };
    },
    async deleteUrgencyRule(principal: Principal, id: string, requestId?: string) {
      const scope = scopeOf(principal);
      if (
        principal.type !== 'STAFF' ||
        !can(principal, 'DELETE', { kind: 'urgency-rule', partnerId: scope.partnerId })
      )
        throw new DomainError('FORBIDDEN', 'Not allowed to delete urgency rules.');
      await repository.deleteUrgencyRule(
        scope,
        new ObjectId(id),
        principal.agentId,
        requestId,
      );
    },
  };
}
export type TeamSettingsService = ReturnType<typeof createTeamSettingsService>;
