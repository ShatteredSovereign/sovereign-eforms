/**
 * sovereign.module.v1 contract types for sovereign-eforms bolt-in discovery.
 */

export const SOVEREIGN_MODULE_CONTRACT = 'sovereign.module.v1' as const;
export const EFORMS_CONTRACT_TAG = 'sovereign.eforms.v1' as const;

/** Seat roles recognized by the Firm Server RBAC gate. */
export type EformsRole = 'owner' | 'partner' | 'preparer' | 'viewer';

/** Auditable actions gated by RBAC. */
export type EformsAction =
  | 'view_summary'
  | 'manage_records'
  | 'run_preflight'
  | 'export_filing'
  | 'unmask_tin';

/** Canonical module manifest registered with sovereign-accounting. */
export interface ModuleManifest {
  readonly contract: typeof SOVEREIGN_MODULE_CONTRACT;
  readonly moduleContractTag: typeof EFORMS_CONTRACT_TAG;
  readonly id: 'eforms';
  readonly name: string;
  readonly version: string;
  readonly description: string;
  readonly required: boolean;
  readonly defaultEnabled: boolean;
  readonly navRoutes: readonly string[];
  readonly dataTables: readonly string[];
}

/** Optional host context supplied when bolted into sovereign-accounting. */
export interface SuiteContextState {
  readonly activeCompanyId?: string | null;
  readonly activeBooksPath?: string | null;
}
