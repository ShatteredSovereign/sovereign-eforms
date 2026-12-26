/**
 * Select IRIS filing records for Original, Correction, Replacement, and void-as-correction.
 */
import { fail, type TaxYear } from '../core/index.ts';
import type { EformsStore, FilingRecord } from '../domain/index.ts';
import { mapGet } from './iris-lookup.ts';
import type { ResolvedIrisOptions } from './iris-options.ts';

function isIrisForm(form: FilingRecord, taxYear: TaxYear): boolean {
  return form.taxYear === taxYear && form.payload.formType !== 'W-2';
}

function isSuperseded(store: EformsStore, formId: string): boolean {
  return store.forms.some((f) => f.supersedesFormId === formId && f.status !== 'void');
}

function selectOriginal(store: EformsStore, taxYear: TaxYear): FilingRecord[] {
  return store.forms.filter((f) => isIrisForm(f, taxYear) && f.status === 'original' && !isSuperseded(store, f.id));
}

function selectCorrected(store: EformsStore, taxYear: TaxYear): FilingRecord[] {
  return store.forms.filter((f) => isIrisForm(f, taxYear) && (f.status === 'corrected' || f.isCorrection));
}

function selectVoids(store: EformsStore, taxYear: TaxYear): FilingRecord[] {
  return store.forms.filter((f) => isIrisForm(f, taxYear) && f.status === 'void');
}

/** Look up UniqueRecordId for a correction form, checking form id then superseded id. */
export function uniqueRecordIdFor(form: FilingRecord, resolved: ResolvedIrisOptions): string | undefined {
  return mapGet(resolved.uniqueRecordIds, form.id, 'formId')
    ?? (form.supersedesFormId !== undefined ? mapGet(resolved.uniqueRecordIds, form.supersedesFormId, 'formId') : undefined);
}

function assertCorrectionRefs(forms: readonly FilingRecord[], resolved: ResolvedIrisOptions): void {
  for (const form of forms) {
    const unique = uniqueRecordIdFor(form, resolved);
    if (unique === undefined) {
      fail('INVALID_INPUT', `Correction/void record ${form.id} is missing UniqueRecordId (PrevUniqueRecordId)`);
    }
  }
}

function selectCorrectionBatch(store: EformsStore, resolved: ResolvedIrisOptions): FilingRecord[] {
  const corrections = [
    ...selectCorrected(store, resolved.taxYear),
    ...(resolved.includeVoidedAsZeroCorrection ? selectVoids(store, resolved.taxYear) : []),
  ];
  if (corrections.length === 0) fail('PREFLIGHT_BLOCKED', 'No correction or void records available for TransmissionTypeCd C');
  assertCorrectionRefs(corrections, resolved);
  return corrections.sort((a, b) => a.id.localeCompare(b.id));
}

/** Select filing records for the resolved transmission type; fail closed on mixed types. */
export function selectIrisForms(store: EformsStore, resolved: ResolvedIrisOptions): FilingRecord[] {
  if (resolved.transmissionTypeCd === 'C') return selectCorrectionBatch(store, resolved);
  const originals = resolved.reissueCorrectedAsOriginal
    ? selectCorrected(store, resolved.taxYear)
    : selectOriginal(store, resolved.taxYear);
  if (originals.length === 0) fail('PREFLIGHT_BLOCKED', 'No original IRIS forms available for this transmission');
  return originals.sort((a, b) => a.id.localeCompare(b.id));
}
