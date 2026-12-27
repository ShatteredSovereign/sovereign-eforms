/**
 * sovereign-eforms public API barrel export (explicit named exports, zero wildcard leakage).
 */
export {
  assertCents, assertInsideRoot, assertIsoDate, assertNonEmptyText, assertNonNegativeCents,
  assertPositiveInt, assertSafeId, assertStateCode, assertTaxYear, assertUsZipCode, isUsCountryCode,
  computeBackupWithholdingCents, decryptVaultPayload, EformsError, encryptVaultPayload, encodeCsv,
  ensureSafeDir, fail, isVaultEnvelope, LOCAL_VAULT_KEY_FILENAME, formatCents, formatCentsDecimal,
  formatCsvCell, neutralizeCsvCell, parseCsv, parseJsonSafe, parseMoneyToCents, readBoundedUtf8,
  resolveVaultKey, stripBidiAndControl, sumCents, TAX_YEAR_2025, TAX_YEAR_2026, VAULT_ALG,
  VAULT_ENVELOPE_FORMAT, writeJsonAtomic, writeTextAtomic,
  type EformsErrorCode, type TaxYear, type VaultEnvelope, type VaultKdf, type VaultKeyMaterial,
  type VaultKeyOptions,
} from './core/index.ts';
export {
  assertEformsActionAllowed, canPerformEformsAction, EFORMS_CONTRACT_TAG, EFORMS_MANIFEST,
  resolveModuleDataDir, SOVEREIGN_MODULE_CONTRACT,
  type EformsAction, type EformsRole, type ModuleManifest, type SuiteContextState,
} from './module-contract/index.ts';
export {
  appendAudit, assertPreflightPassed, bindPayerClient, buildClient1096Totals, buildClientW3Summaries,
  buildW3Summary, CFSF_STATE_CODES, clientArchivePath, correctForm, createEmptyStore, EFORMS_STORE_AAD,
  exportClientEformsArchive, filingBelongsToClient, hashClientArchiveFile, listClientFilings,
  optionalSafeId, listClientPayers, listClientRecipients, listClientYears, migrateStore,
  rolloverClientYear, STORE_SCHEMA_VERSION, storeNeedsMigration, formatTin, getActiveForms,
  getCfsfStateNumericCode, evaluateFormReportability, evaluateMiscReportability, evaluateNecReportability,
  getTaxYearRules, initStore, loadStore, maskTin, migrateStoreToEncrypted, normalizeTinDigits,
  recordForm, redactStoreForDisplay, requiresBackupWithholding, resolveNecThresholdCents, runPreflight,
  sanitizeLogText, saveStore, upsertPayer, upsertRecipient, validateFormPayload, validateTin,
  assertFormType, assertPaymentCategory, sanitizePostalAddress, isForeignAddress, isIrsTestIssuerTin,
  verifyAuditChain, voidForm,
  type AuditEntry, type Client1096Totals, type ClientAttachmentRef, type ClientYearRolloverRecord,
  type EformsSettings, type EformsStore, type ExportClientArchiveInput, type ExportClientArchiveResult,
  type FilingRecord, type FilingStatus, type Form1098Payload, type Form1099DivPayload,
  type Form1099IntPayload, type Form1099KPayload, type Form1099MiscPayload, type Form1099NecPayload,
  type Form1099RPayload, type FormPayload, type FormType, type FormW2Payload, type NecPaymentCategory,
  type PayeeEntityType, type PayerRecord, type PostalAddress, type PreflightIssue, type PreflightReport,
  type RecipientRecord, type ReportabilityResult, type RecordFormInput, type RolloverClientYearInput,
  type RolloverClientYearResult, type TaxYearRuleSet, type TinType, type TinValidationResult,
  type UpsertPayerInput, type UpsertRecipientInput, type W2Box12Item, type W3Summary, type W9Status,
} from './domain/index.ts';
export {
  assertIrisXmlValid, EFW2_RECORD_LENGTH, escapeXml, exportEfw2, exportIrisXml, IRIS_NS,
  IRIS_SCHEMA_PACKAGE, IRIS_SCHEMA_VERSION, irisSchemaPinForYear, renderIrisFormElement, validateIrisXml,
  type Efw2ExportManifest, type Efw2ExportResult, type Form1096FormTotal, type Form1096Summary,
  type IrisCorrectionKind, type IrisDiagnostic, type IrisExportManifest, type IrisExportOptions,
  type IrisExportResult, type IrisFormRenderExtras, type IrisSchemaPin, type IrisTestCd,
  type IrisTransmissionTypeCd, type IrisValidationReport,
} from './transmitters/index.ts';
export {
  applyEntityProfile, ENTITY_PROFILE_MAX_BYTES, ENTITY_PROFILE_SCHEMA, importAccountingApVendors,
  importEntityProfileFile, importEntityProfileValue, importFormsCsv, importPayrollW2Summaries,
  loadEntityProfile, maskProfileAccount, maskProfileEin, maskProfileText, maskProfileValue,
  readEntityProfileFile, serializeEntityProfile, validateEntityProfile,
  writeEntityProfileFile,
  type AccountingApVendorRecord, type CsvImportSummary, type EntityProfile,
  type EntityProfileImportSummary, type PayrollW2BridgeRecord,
} from './import/index.ts';
export {
  assertLoopbackHost, assertLoopbackOpenUrl, browserLaunchPlan, escapeHtml, openLoopbackBrowser,
  renderDashboardHtml, renderRecipientCopyHtml, renderSovereignCrownSvg, SOVEREIGN_PALETTE,
  startEformsServer, type BrowserLaunchPlan, type EformsServerOptions, type RecipientCopyOptions,
} from './ui/index.ts';
export {
  EMBEDDED_LICENSE_PUBLIC_KEY, embeddedLicensePublicKeyBytes, embeddedLicensePublicKeySha256,
  rawEd25519PublicKeyToSpki, resolveLicensePublicKey,
} from './support/license-public-key.ts';
export {
  eformsGateFailure, issuedAtIsoDate, readVerifiedLicenseMeta, skuCoversEforms, updateWindowThrough,
  type ProductGateFailure, type VerifiedLicenseMeta,
} from './support/product-entitlement.ts';
export {
  activateLicenseKey, deactivateLicenseKey, getActiveLicenseStatus, licenseKeyFingerprint,
  LICENSE_PERPETUAL_NOTICE, type ActiveLicenseStatus,
} from './support/license-store.ts';
export { loadLicensePublicKey, verifyLicenseEntitlement } from './support/licensing.ts';
