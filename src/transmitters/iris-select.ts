/**
 * Resolve IRIS export options for Original, Correction, and Replacement transmissions.
 * Fail closed when correction/replacement reference IDs are missing.
 */
import { fail, TAX_YEAR_2026, type TaxYear } from '../core/index.ts';
import { assertReceiptId, assertUniqueRecordId, assertUniqueSubmissionId } from './iris-ids.ts';
import { assertSafeLookupKey } from './iris-lookup.ts';
import type { IrisExportOptions, ResolvedIrisOptions } from './iris-options.ts';
import { DEFAULT_SOFTWARE_ID, SOFTWARE_ID_PATTERN } from './iris-schema.ts';

function resolveSoftwareId(raw: string | undefined): string {
  const id = raw ?? DEFAULT_SOFTWARE_ID;
  if (!SOFTWARE_ID_PATTERN.test(id)) fail('INVALID_INPUT', 'SoftwareId must be 1..10 alphanumeric characters');
  return id;
}

function guardMapKeys(map: ReadonlyMap<string, string>, label: string): void {
  for (const key of map.keys()) assertSafeLookupKey(key, label);
}

function resolveMaps(options: IrisExportOptions): Pick<ResolvedIrisOptions, 'uniqueRecordIds' | 'originalUniqueSubmissionIds'> {
  const uniqueRecordIds = options.uniqueRecordIds ?? new Map<string, string>();
  const originalUniqueSubmissionIds = options.originalUniqueSubmissionIds ?? new Map<string, string>();
  guardMapKeys(uniqueRecordIds, 'formId');
  guardMapKeys(originalUniqueSubmissionIds, 'submissionId');
  return { uniqueRecordIds, originalUniqueSubmissionIds };
}

function requireReceipt(options: IrisExportOptions, transmissionTypeCd: ResolvedIrisOptions['transmissionTypeCd']): void {
  if (transmissionTypeCd === 'O') return;
  if (options.originalReceiptId === undefined) {
    fail('INVALID_INPUT', 'Correction and replacement transmissions require OriginalReceiptId');
  }
}

function validateOptionIds(options: IrisExportOptions, maps: Pick<ResolvedIrisOptions, 'uniqueRecordIds' | 'originalUniqueSubmissionIds'>): void {
  if (options.originalReceiptId !== undefined) assertReceiptId(options.originalReceiptId);
  for (const id of maps.uniqueRecordIds.values()) assertUniqueRecordId(id);
  for (const id of maps.originalUniqueSubmissionIds.values()) assertUniqueSubmissionId(id);
}

function optionalResolved(options: IrisExportOptions): Pick<ResolvedIrisOptions, 'originalReceiptId' | 'contactPhone'> {
  return {
    ...(options.originalReceiptId !== undefined ? { originalReceiptId: options.originalReceiptId } : {}),
    ...(options.contactPhone !== undefined ? { contactPhone: options.contactPhone } : {}),
  };
}

function defaultedFlags(options: IrisExportOptions, transmissionTypeCd: ResolvedIrisOptions['transmissionTypeCd'], correctionKind: ResolvedIrisOptions['correctionKind']): Pick<ResolvedIrisOptions, 'zeroAmounts' | 'includeVoidedAsZeroCorrection' | 'reissueCorrectedAsOriginal' | 'includeNonReportable' | 'skippedNonReportableCount'> {
  return {
    zeroAmounts: options.zeroAmounts === true || correctionKind === 'type2',
    includeVoidedAsZeroCorrection: options.includeVoidedAsZeroCorrection ?? transmissionTypeCd === 'C',
    reissueCorrectedAsOriginal: options.reissueCorrectedAsOriginal === true,
    includeNonReportable: options.includeNonReportable === true,
    skippedNonReportableCount: 0,
  };
}

/** Resolve export options and enforce Original/Correction/Replacement reference IDs. */
export function resolveIrisOptions(taxYear: TaxYear, options: IrisExportOptions = {}): ResolvedIrisOptions {
  const transmissionTypeCd = options.transmissionTypeCd ?? 'O';
  const maps = resolveMaps(options);
  requireReceipt(options, transmissionTypeCd);
  validateOptionIds(options, maps);
  const correctionKind = options.correctionKind ?? 'type1';
  return {
    taxYear,
    transmissionTypeCd,
    testCd: options.testCd ?? 'T',
    softwareId: resolveSoftwareId(options.softwareId),
    priorYearDataInd: options.priorYearDataInd ?? taxYear < TAX_YEAR_2026,
    correctionKind,
    ...defaultedFlags(options, transmissionTypeCd, correctionKind),
    ...maps,
    ...optionalResolved(options),
  };
}
