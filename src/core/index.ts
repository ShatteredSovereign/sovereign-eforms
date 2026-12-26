/**
 * Core primitives barrel export.
 */
export { EformsError, fail, type EformsErrorCode } from './errors.ts';
export {
  assertCents,
  assertNonNegativeCents,
  computeBackupWithholdingCents,
  formatCents,
  formatCentsDecimal,
  parseMoneyToCents,
  sumCents,
} from './money.ts';
export {
  assertIsoDate,
  assertNonEmptyText,
  assertPositiveInt,
  assertSafeId,
  assertStateCode,
  assertTaxYear,
  assertUsZipCode,
  isUsCountryCode,
  stripBidiAndControl,
  TAX_YEAR_2025,
  TAX_YEAR_2026,
  type TaxYear,
} from './validate.ts';
export { encodeCsv, formatCsvCell, neutralizeCsvCell, parseCsv } from './csv.ts';
export {
  assertInsideRoot,
  ensureSafeDir,
  parseJsonSafe,
  readBoundedUtf8,
  writeJsonAtomic,
  writeTextAtomic,
} from './fs-atomic.ts';
export {
  decryptVaultPayload,
  encryptVaultPayload,
  isVaultEnvelope,
  VAULT_ALG,
  VAULT_ENVELOPE_FORMAT,
  type VaultEnvelope,
  type VaultKdf,
  type VaultKeyMaterial,
} from './vault-crypto.ts';
export {
  LOCAL_VAULT_KEY_FILENAME,
  resolveVaultKey,
  type VaultKeyOptions,
} from './vault-key.ts';
