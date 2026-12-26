/**
 * Role-based access control for sovereign-eforms sensitive operations (TIN unmasking, IRS/SSA export).
 */
import { fail } from '../core/index.ts';
import type { EformsAction, EformsRole } from './types.ts';

const ROLE_PERMISSIONS: ReadonlyMap<EformsRole, ReadonlySet<EformsAction>> = new Map([
  ['owner', new Set<EformsAction>(['view_summary', 'manage_records', 'run_preflight', 'export_filing', 'unmask_tin'])],
  ['partner', new Set<EformsAction>(['view_summary', 'manage_records', 'run_preflight', 'export_filing', 'unmask_tin'])],
  ['preparer', new Set<EformsAction>(['view_summary', 'manage_records', 'run_preflight', 'export_filing'])],
  ['viewer', new Set<EformsAction>(['view_summary', 'run_preflight'])],
]);

/** Return true if role is allowed to perform action. */
export function canPerformEformsAction(role: EformsRole, action: EformsAction): boolean {
  const allowed = ROLE_PERMISSIONS.get(role);
  return allowed !== undefined && allowed.has(action);
}

/** Fail closed with UNAUTHORIZED if role lacks permission for action. */
export function assertEformsActionAllowed(role: EformsRole, action: EformsAction): void {
  if (!canPerformEformsAction(role, action)) {
    fail('UNAUTHORIZED', `Role "${role}" is not permitted to perform "${action}"`);
  }
}
