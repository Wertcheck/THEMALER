/** Identities and permissions. Every service call names its actor; AI agents get no implicit rights. */
export type Role = 'public' | 'operator' | 'system' | 'ai_agent';

export interface Actor { id: string; role: Role }

export type Permission =
  | 'inquiry.create'
  | 'inquiry.read'
  | 'inquiry.update'
  | 'inquiry.delete'
  | 'appointment.create'
  | 'appointment.read'
  | 'appointment.update'
  | 'appointment.delete'
  | 'data.purge';

const grants: Record<Role, readonly Permission[]> = {
  public: ['inquiry.create', 'appointment.create'],
  operator: [
    'inquiry.create', 'inquiry.read', 'inquiry.update', 'inquiry.delete',
    'appointment.create', 'appointment.read', 'appointment.update', 'appointment.delete', 'data.purge',
  ],
  system: ['data.purge'],
  // AI agents may only propose actions (see core/ai.ts); a human executes them.
  ai_agent: [],
};

export class PermissionError extends Error {}

export function assertCan(actor: Actor, permission: Permission): void {
  if (!grants[actor.role].includes(permission)) {
    throw new PermissionError(`${actor.role} is not allowed to ${permission}`);
  }
}

export const publicVisitor: Actor = { id: 'website-visitor', role: 'public' };
export const systemActor: Actor = { id: 'system', role: 'system' };
