/**
 * Domain layer barrel export.
 */
export type * from './types.ts';
export {
  formatTin,
  maskTin,
  normalizeTinDigits,
  requiresBackupWithholding,
  sanitizeLogText,
  validateTin,
  assertTinInputFormat,
  isIrsTestIssuerTin,
  type TinValidationResult,
} from './tin.ts';
export {
  CFSF_STATE_CODES,
  getCfsfStateNumericCode,
  getTaxYearRules,
  resolveNecThresholdCents,
  type TaxYearRuleSet,
} from './tax-year-rules.ts';
export {
  evaluateFormReportability,
  evaluateMiscReportability,
  evaluateNecReportability,
  type NecPaymentCategory,
  type PayeeEntityType,
  type ReportabilityResult,
} from './reportability.ts';
export { appendAudit, verifyAuditChain } from './audit.ts';
export {
  bindPayerClient,
  clientFileExists,
  filingBelongsToClient,
  findOwnedRecord,
  listClientFilings,
  listClientPayers,
  listClientRecipients,
  listClientYears,
  optionalSafeId,
  recordBelongsToClient,
  resolveFilingClientId,
  resolveFilingEngagementId,
} from './client-link.ts';
export {
  containsRawArchiveSecret,
  isSensitiveArchiveKey,
  maskArchiveTree,
} from './archive-mask.ts';
export {
  clientArchivePath,
  exportClientEformsArchive,
  hashClientArchiveFile,
  verifyClientEformsArchive,
  type ClientArchiveVerification,
  type ExportClientArchiveInput,
  type ExportClientArchiveResult,
} from './client-archive.ts';
export { buildClient1096Totals, buildClientW3Summaries, type Client1096Totals } from './client-archive-totals.ts';
export { migrateStore, storeNeedsMigration, STORE_SCHEMA_VERSION } from './migrate.ts';
export {
  findOwnedRollover,
  rolloverClientYear,
  rolloverFileId,
  type RolloverClientYearInput,
  type RolloverClientYearResult,
} from './rollover.ts';
export { assertFormType, assertPaymentCategory, validateFormPayload } from './forms-validate.ts';
export {
  assertEntityType,
  assertPartyTin,
  assertTinMatchesEntity,
  isForeignAddress,
  postalAddressIssue,
  sanitizePostalAddress,
} from './identity.ts';
export {
  buildW3Summary,
  correctForm,
  getActiveForms,
  recordForm,
  voidForm,
  type RecordFormInput,
} from './forms.ts';
export { assertPreflightPassed, runPreflight } from './preflight.ts';
export {
  createEmptyStore,
  EFORMS_STORE_AAD,
  initStore,
  loadStore,
  migrateStoreToEncrypted,
  redactStoreForDisplay,
  saveStore,
  upsertPayer,
  upsertRecipient,
  type UpsertPayerInput,
  type UpsertRecipientInput,
} from './store.ts';
export type { ClientAttachmentRef, ClientYearRolloverRecord } from './types.ts';
