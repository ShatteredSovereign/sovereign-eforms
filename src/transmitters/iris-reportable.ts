/**
 * Exclude non-reportable 1099-NEC/MISC records from IRIS export unless opted in.
 */
import type { EformsStore, FilingRecord } from '../domain/index.ts';
import { evaluateFormReportability } from '../domain/index.ts';

/** Result of partitioning IRIS forms by Suite 5 reportability. */
export interface ReportablePartition {
  readonly included: FilingRecord[];
  readonly skippedNonReportableCount: number;
}

function isReportable(store: EformsStore, form: FilingRecord): boolean {
  const recipient = store.recipients.find((r) => r.id === form.recipientId);
  const verdict = evaluateFormReportability(form, recipient, store.settings.necThresholdOverrideCents);
  return verdict === undefined || verdict.reportable;
}

/** Keep reportable forms; optionally force-include non-reportable records. */
export function partitionReportableForms(
  store: EformsStore,
  forms: readonly FilingRecord[],
  includeNonReportable: boolean,
): ReportablePartition {
  if (includeNonReportable) return { included: [...forms], skippedNonReportableCount: 0 };
  const included: FilingRecord[] = [];
  let skippedNonReportableCount = 0;
  for (const form of forms) {
    if (isReportable(store, form)) included.push(form);
    else skippedNonReportableCount++;
  }
  return { included, skippedNonReportableCount };
}
