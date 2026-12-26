/**
 * IRS SMF027: ATS/test transmissions require a 000-prefixed issuer TIN.
 */
import { fail } from '../core/index.ts';
import { isIrsTestIssuerTin, type EformsStore, type FilingRecord } from '../domain/index.ts';
import type { IrisTestCd } from './iris-options.ts';

/** Fail closed when TestCd T is paired with a production issuer TIN. */
export function assertSmf027TestTins(
  store: EformsStore,
  forms: readonly FilingRecord[],
  testCd: IrisTestCd,
): void {
  if (testCd !== 'T') return;
  const seen = new Set<string>();
  for (const form of forms) {
    if (seen.has(form.payerId)) continue;
    seen.add(form.payerId);
    const payer = store.payers.find((p) => p.id === form.payerId);
    if (payer !== undefined && !isIrsTestIssuerTin(payer.tin)) {
      fail(
        'PREFLIGHT_BLOCKED',
        `IRS SMF027: TestCd T requires a 000-prefixed issuer TIN for payer ${payer.id}; switch to TestCd P for production`,
      );
    }
  }
}
