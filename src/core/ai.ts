/**
 * Extension point for the Corporate LLM. Phase 1 ships no AI feature and no implementation.
 * Contract: an agent can only *propose* an action; execution needs a recorded human approval.
 */
import type { Actor, Permission } from './identity.ts';

export interface ActionProposal {
  id: string;
  proposedBy: Actor;
  permissionRequired: Permission;
  summary: string;
  payload: unknown;
  status: 'pending' | 'approved' | 'rejected' | 'executed';
  decidedBy: string | null;
}

export interface AiGateway {
  propose(proposal: Omit<ActionProposal, 'status' | 'decidedBy'>): Promise<ActionProposal>;
}
