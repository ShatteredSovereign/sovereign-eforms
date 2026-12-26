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
