/**
 * sovereign.module.v1 manifest and non-destructive storage path resolver.
 */
import { dirname } from 'node:path';
import { assertInsideRoot, assertSafeId, ensureSafeDir } from '../core/index.ts';
import {
  EFORMS_CONTRACT_TAG,
  SOVEREIGN_MODULE_CONTRACT,
  type ModuleManifest,
  type SuiteContextState,
} from './types.ts';

/** Canonical module manifest exported for sovereign-accounting bolt-in discovery. */
export const EFORMS_MANIFEST: ModuleManifest = {
  contract: SOVEREIGN_MODULE_CONTRACT,
  moduleContractTag: EFORMS_CONTRACT_TAG,
  id: 'eforms',
  name: 'Information Returns (eForms)',
  version: '0.2.1',
  description: 'Standalone & bolt-in 1099-NEC/MISC/INT/DIV/R/K, 1098, W-2/W-3, W-9/TIN governance, IRS IRIS XML, and SSA EFW2 transmitter.',
  required: false,
  defaultEnabled: true,
  navRoutes: ['/eforms', '/eforms/w9', '/eforms/preflight', '/eforms/transmit'],
  dataTables: ['ef_payers', 'ef_recipients', 'ef_forms', 'ef_audit_log'],
};

function trimmedOrNull(value: string | null | undefined): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Resolve the non-destructive module data directory ('eforms/') for standalone or bolted-in mode.
 * Disabling the module in the host shell never deletes or mutates this folder.
 */
export function resolveModuleDataDir(
  baseDir: string,
  context?: Pick<SuiteContextState, 'activeCompanyId' | 'activeBooksPath'>,
): string {
  const booksPath = trimmedOrNull(context?.activeBooksPath);
  if (booksPath !== null) {
    const booksParent = ensureSafeDir(dirname(booksPath));
    return ensureSafeDir(assertInsideRoot(booksParent, 'eforms'));
  }
  const safeBase = ensureSafeDir(baseDir);
  const companyId = trimmedOrNull(context?.activeCompanyId);
  if (companyId !== null) {
    const cid = assertSafeId(companyId, 'activeCompanyId');
    return ensureSafeDir(assertInsideRoot(safeBase, `${cid}/eforms`));
  }
  return ensureSafeDir(assertInsideRoot(safeBase, 'eforms'));
}
