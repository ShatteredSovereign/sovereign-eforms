/**
 * Prepare IRIS export context: options, selected forms, transmitter identity, and buckets.
 */
import { fail, type TaxYear } from '../core/index.ts';
import type { EformsStore, FilingRecord, PayerRecord } from '../domain/index.ts';
import type { IrisRenderCtx } from './iris-assemble.ts';
import { groupIrisSubmissions, type IrisSubmissionBucket } from './iris-group.ts';
import { assertTcc, buildUniqueTransmissionId } from './iris-ids.ts';
import { normalizePhoneDigits } from './iris-party.ts';
import type { ResolvedIrisOptions } from './iris-options.ts';
import { partitionReportableForms } from './iris-reportable.ts';
import { selectIrisForms } from './iris-select-forms.ts';
import { assertSmf027TestTins } from './iris-smf027.ts';

/** Prepared IRIS transmission inputs after fail-closed selection. */
export interface IrisPreparedExport {
  readonly resolved: ResolvedIrisOptions;
  readonly forms: FilingRecord[];
  readonly transmitter: PayerRecord;
  readonly tcc: string;
  readonly phone: string;
  readonly utid: string;
  readonly buckets: IrisSubmissionBucket[];
  readonly ctx: IrisRenderCtx;
  readonly skippedNonReportableCount: number;
}

function transmitterOf(store: EformsStore, forms: readonly FilingRecord[]): PayerRecord {
  const ids = [...new Set(forms.map((f) => f.payerId))].sort();
  const first = ids[0];
  if (first === undefined) fail('PREFLIGHT_BLOCKED', 'No IRIS payer found');
  const payer = store.payers.find((p) => p.id === first);
  if (payer === undefined) fail('NOT_FOUND', `Payer not found: ${first}`);
  return payer;
}

/** Select records and build deterministic transmission identity for resolved options. */
export function prepareIrisExport(store: EformsStore, taxYear: TaxYear, resolved: ResolvedIrisOptions): IrisPreparedExport {
  const selected = selectIrisForms(store, resolved);
  const partitioned = resolved.transmissionTypeCd === 'C'
    ? { included: selected, skippedNonReportableCount: 0 }
    : partitionReportableForms(store, selected, resolved.includeNonReportable);
  if (partitioned.included.length === 0) {
    fail('PREFLIGHT_BLOCKED', `No reportable IRIS forms available (${partitioned.skippedNonReportableCount} non-reportable form(s) skipped)`);
  }
  const forms = partitioned.included;
  assertSmf027TestTins(store, forms, resolved.testCd);
  const transmitter = transmitterOf(store, forms);
  const tcc = assertTcc(transmitter.irisTcc ?? '');
  const phone = normalizePhoneDigits(resolved.contactPhone ?? transmitter.phone, 'transmitter phone');
  const cfsfStates = new Set<string>();
  const ctx: IrisRenderCtx = {
    resolved,
    recipients: new Map(store.recipients.map((r) => [r.id, r])),
    payers: new Map(store.payers.map((p) => [p.id, p])),
    cfsfStates,
  };
  const utid = buildUniqueTransmissionId(tcc, `${taxYear}|${tcc}|${resolved.transmissionTypeCd}|${forms.map((f) => f.id).join(',')}`);
  return {
    resolved: { ...resolved, skippedNonReportableCount: partitioned.skippedNonReportableCount },
    forms,
    transmitter,
    tcc,
    phone,
    utid,
    buckets: groupIrisSubmissions(forms),
    ctx,
    skippedNonReportableCount: partitioned.skippedNonReportableCount,
  };
}
