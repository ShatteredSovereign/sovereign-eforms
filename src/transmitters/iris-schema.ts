/**
 * IRS IRIS A2A schema constants targeted by this exporter.
 *
 * Target: IRS Publication 5718 (Rev. 11-2026). Schema packages are pinned per
 * filing year (TY2025 = 2025v3.1, TY2026 = 2026v1.2). SchemaVersionNum 5.0.7
 * is required for ATS transmissions TY2022-TY2026 effective 2026-10-07.
 * Official XSDs are distributed only through IRS e-Services SOR; local
 * validation is structural/business-rule based, not a live XSD/ATS upload.
 * CPA REVIEW ITEM: confirm against the current SOR schema package before filing.
 */
import type { TaxYear } from '../core/index.ts';

/** Default IRIS information-return namespace (IRS-IRIntakeTransmissionMessage.xsd). */
export const IRIS_NS = 'urn:us:gov:treasury:irs:ir';

/**
 * Common IRS MeF/IRIS namespace. TY2026 IRIS A2A payloads published in
 * IRS-IRefileTypes.xsd use the default `ir` namespace for shared types;
 * `xmlns:irs` is accepted by the local validator when present.
 */
export const IRS_COMMON_NS = 'urn:us:gov:treasury:irs:common';

/** ATS SchemaVersionNum required for TY2022-TY2026 IRIS ATS transmissions. */
export const IRIS_SCHEMA_VERSION = '5.0.7';

/** Per-year IRIS schema pin. CPA REVIEW ITEM. */
export interface IrisSchemaPin {
  readonly taxYear: TaxYear;
  readonly schemaPackage: string;
  readonly schemaVersionNum: string;
  readonly cpaReviewItem: 'CPA REVIEW ITEM';
}

const SCHEMA_PINS: ReadonlyMap<TaxYear, IrisSchemaPin> = new Map([
  [2025, { taxYear: 2025, schemaPackage: 'TY2025 IRIS XML Schema v3.1 / Pub 5718 (Rev. 11-2026)', schemaVersionNum: '5.0.7', cpaReviewItem: 'CPA REVIEW ITEM' }],
  [2026, { taxYear: 2026, schemaPackage: 'TY2026 IRIS XML Schema v1.2 / Pub 5718 (Rev. 11-2026)', schemaVersionNum: '5.0.7', cpaReviewItem: 'CPA REVIEW ITEM' }],
]);

/** Return the pinned IRIS schema package and SchemaVersionNum for a filing year. */
export function irisSchemaPinForYear(taxYear: TaxYear): IrisSchemaPin {
  const pin = SCHEMA_PINS.get(taxYear);
  if (pin === undefined) {
    throw new Error(`Unsupported IRIS schema tax year: ${taxYear}`);
  }
  return pin;
}

/** Human-readable TY2026 schema package identifier documented in README/CHANGELOG. */
export const IRIS_SCHEMA_PACKAGE = irisSchemaPinForYear(2026).schemaPackage;

/** Placeholder in-house SoftwareId pending IRS assignment. CPA REVIEW ITEM. */
export const DEFAULT_SOFTWARE_ID = 'SOVEFORMS';

/** IRIS A2A UniqueTransmissionId pattern (UUID:IRIS:TCC::A). */
export const UTID_PATTERN =
  /^[0-9a-zA-Z]{8}-[0-9a-zA-Z]{4}-[0-9a-zA-Z]{4}-[0-9a-zA-Z]{4}-[0-9a-zA-Z]{12}:IRIS:[a-zA-Z0-9]{5}::A$/;

/** Five-character alphanumeric Transmitter Control Code. */
export const TCC_PATTERN = /^[A-Za-z0-9]{5}$/;

/** IRS IRIS Receipt ID: Year-11 digits-9 alphanumeric. */
export const RECEIPT_ID_PATTERN = /^[1-9][0-9]{3}-[0-9]{11}-[0-9A-Za-z]{9}$/;

/** UniqueRecordId = ReceiptId|SubmissionId|RecordId. */
export const UNIQUE_RECORD_ID_PATTERN =
  /^[1-9][0-9]{3}-[0-9]{11}-[0-9A-Za-z]{9}\|[1-9][0-9]{0,7}\|[1-9][0-9]{0,7}$/;

/** OriginalUniqueSubmissionId = ReceiptId|SubmissionId. */
export const UNIQUE_SUBMISSION_ID_PATTERN =
  /^[1-9][0-9]{3}-[0-9]{11}-[0-9A-Za-z]{9}\|[1-9][0-9]{0,7}$/;

/** IRS decimal amount: non-negative, exactly two fractional digits. */
export const IRS_AMOUNT_PATTERN = /^(?:0|[1-9][0-9]{0,14})\.[0-9]{2}$/;

/** Nine-digit TIN with no hyphens (IRIS TINType). */
export const TIN_DIGITS_PATTERN = /^[0-9]{9}$/;

/** IRIS SubmissionId / RecordId: positive integer, max 8 digits. */
export const POSITIVE_ID_PATTERN = /^[1-9][0-9]{0,7}$/;

/** SoftwareId: up to 10 alphanumeric characters. */
export const SOFTWARE_ID_PATTERN = /^[A-Za-z0-9]{1,10}$/;

/** Contact phone: 10-30 digits, optional commas per ContactPhoneNumberType. */
export const PHONE_PATTERN = /^[0-9,]{10,30}$/;

/** US ZIP: 5, 9, or 12 digits. */
export const ZIP_PATTERN = /^[0-9]{5}(?:[0-9]{4}|[0-9]{7})?$/;

/** Maximum IRIS submission record count (Pub 5718 §2.1). */
export const MAX_SUBMISSION_RECORDS = 30_000;

/** Maximum IRIS transmission size in bytes (Pub 5718 §2.1). */
export const MAX_TRANSMISSION_BYTES = 100 * 1024 * 1024;

/** Supported IRIS FormTypeCd values for currently implemented 1099/1098 forms. */
export const IRIS_FORM_TYPE_CD: ReadonlyMap<string, string> = new Map([
  ['1099-NEC', '1099NEC'],
  ['1099-MISC', '1099MISC'],
  ['1099-INT', '1099INT'],
  ['1099-DIV', '1099DIV'],
  ['1099-R', '1099R'],
  ['1099-K', '1099K'],
  ['1098', '1098'],
]);

/** Official IRIS form detail element names keyed by FormTypeCd. */
export const IRIS_FORM_DETAIL_TAG: ReadonlyMap<string, string> = new Map([
  ['1099NEC', 'Form1099NECDetail'],
  ['1099MISC', 'Form1099MISCDetail'],
  ['1099INT', 'Form1099INTDetail'],
  ['1099DIV', 'Form1099DIVDetail'],
  ['1099R', 'Form1099RDetail'],
  ['1099K', 'Form1099KDetail'],
  ['1098', 'Form1098Detail'],
]);

/** Official IRIS submission total group names keyed by FormTypeCd. */
export const IRIS_FORM_TOTAL_TAG: ReadonlyMap<string, string> = new Map([
  ['1099NEC', 'Form1099NECTotalAmtGrp'],
  ['1099MISC', 'Form1099MISCTotalAmtGrp'],
  ['1099INT', 'Form1099INTTotalAmtGrp'],
  ['1099DIV', 'Form1099DIVTotalAmtGrp'],
  ['1099R', 'Form1099RTotalAmtGrp'],
  ['1099K', 'Form1099KTotalAmtGrp'],
  ['1098', 'Form1098TotalAmtGrp'],
]);

/** Required IRTransmissionManifest child order (TY2026 XSD v1.2). */
export const MANIFEST_CHILD_ORDER: readonly string[] = [
  'SchemaVersionNum',
  'UniqueTransmissionId',
  'TaxYr',
  'PriorYearDataInd',
  'TransmissionTypeCd',
  'TestCd',
  'OriginalReceiptId',
  'TransmitterGrp',
  'VendorCd',
  'SoftwareId',
  'VendorGrp',
  'TotalIssuerFormCnt',
  'TotalRecipientFormCnt',
  'PaperSubmissionInd',
  'MediaSourceCd',
  'SubmissionChannelCd',
];

/** Required IRSubmission1Header child order (optional children omitted when absent). */
export const SUBMISSION_HEADER_ORDER: readonly string[] = [
  'SubmissionId',
  'OriginalUniqueSubmissionId',
  'TaxYr',
  'IssuerDetail',
  'FormTypeCd',
  'ParentFormTypeCd',
  'CFSFElectionInd',
  'TotalReportedRcpntFormCnt',
  'IRSubmission1FormTotals',
];
