import type { AgentRole, AgentSide } from '@ecomdy/contracts';

/**
 * INV-3: every repository for partner-owned data takes a Scope. It is derived from the
 * authenticated principal, never from request input. `partnerId: null` means Ecomdy-owned data.
 */
export interface Scope {
  readonly side: AgentSide;
  readonly partnerId: string | null;
}

export type Principal =
  | { type: 'STAFF'; agentId: string; side: AgentSide; role: AgentRole; partnerId: string | null }
  | { type: 'AI_AGENT'; runId: string; scope: Scope; allowedTools: readonly string[] };

export const scopeOf = (principal: Principal): Scope =>
  principal.type === 'STAFF'
    ? { side: principal.side, partnerId: principal.partnerId }
    : principal.scope;
