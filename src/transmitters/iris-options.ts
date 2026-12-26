/**
 * IRIS export options for Original / Correction / Replacement transmissions.
 */
import type { TaxYear } from '../core/index.ts';

/** IRS TransmissionTypeCd: Original, Correction, or Replacement. */
export type IrisTransmissionTypeCd = 'O' | 'C' | 'R';

/** IRS TestCd: T = ATS/test, P = production. */
export type IrisTestCd = 'T' | 'P';

/**
 * Correction workflow:
 * - type1: Pub 5718 1-step (amounts, codes, name/TIN) with CorrectedInd=1
 * - type2: Pub 5718 2-step first transmission (zero amounts) then a later Original reissue
 * CPA REVIEW ITEM: Pub 5718 2-step is wrong-form-type; FIRE Type 2 was wrong TIN/name.
 * Wrong TIN/name in IRIS is a 1-step correction.
 */
export type IrisCorrectionKind = 'type1' | 'type2';

/** Optional controls for deterministic IRIS A2A export. */
export interface IrisExportOptions {
  readonly transmissionTypeCd?: IrisTransmissionTypeCd;
  readonly testCd?: IrisTestCd;
  readonly originalReceiptId?: string;
  readonly softwareId?: string;
  readonly contactPhone?: string;
  readonly priorYearDataInd?: boolean;
  readonly correctionKind?: IrisCorrectionKind;
  readonly uniqueRecordIds?: ReadonlyMap<string, string>;
  readonly originalUniqueSubmissionIds?: ReadonlyMap<string, string>;
  readonly zeroAmounts?: boolean;
  readonly includeVoidedAsZeroCorrection?: boolean;
  readonly reissueCorrectedAsOriginal?: boolean;
  readonly includeNonReportable?: boolean;
}

/** Fully resolved export options with fail-closed defaults. */
export interface ResolvedIrisOptions {
  readonly taxYear: TaxYear;
  readonly transmissionTypeCd: IrisTransmissionTypeCd;
  readonly testCd: IrisTestCd;
  readonly originalReceiptId?: string;
  readonly softwareId: string;
  readonly contactPhone?: string;
  readonly priorYearDataInd: boolean;
  readonly correctionKind: IrisCorrectionKind;
  readonly uniqueRecordIds: ReadonlyMap<string, string>;
  readonly originalUniqueSubmissionIds: ReadonlyMap<string, string>;
  readonly zeroAmounts: boolean;
  readonly includeVoidedAsZeroCorrection: boolean;
  readonly reissueCorrectedAsOriginal: boolean;
  readonly includeNonReportable: boolean;
  readonly skippedNonReportableCount: number;
}
