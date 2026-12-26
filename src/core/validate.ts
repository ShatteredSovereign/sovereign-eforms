/**
 * Input validators and invisible-Unicode / bidi sanitizers (FM-012, FM-026, FM-029).
 */
import { fail } from './errors.ts';

const SAFE_ID_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const STATE_CODE_PATTERN = /^[A-Z]{2}$/;
const BIDI_ZERO_WIDTH_PATTERN = /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;
const ASCII_CTRL_MAX = 0x1f;
const C1_CTRL_MIN = 0x7f;
const C1_CTRL_MAX = 0x9f;
const DEFAULT_MAX_TEXT_LEN = 200;
const ISO_DATE_LEN = 10;

/** Tax year 2025 statutory constant. */
export const TAX_YEAR_2025 = 2025 as const;
/** Tax year 2026 statutory constant. */
export const TAX_YEAR_2026 = 2026 as const;

/** Supported information-return tax years. */
export type TaxYear = typeof TAX_YEAR_2025 | typeof TAX_YEAR_2026;

function isControlCharCode(code: number): boolean {
  return code <= ASCII_CTRL_MAX || (code >= C1_CTRL_MIN && code <= C1_CTRL_MAX);
}

/** Strip control characters, zero-width chars, and Unicode bidirectional overrides (FM-012). */
export function stripBidiAndControl(raw: string): string {
  const withoutBidi = raw.replace(BIDI_ZERO_WIDTH_PATTERN, '');
  let out = '';
  for (let i = 0; i < withoutBidi.length; i++) {
    const code = withoutBidi.charCodeAt(i);
    if (!isControlCharCode(code)) out += withoutBidi[i] ?? '';
  }
  return out.trim();
}

/** Validate a safe identifier (alphanumeric, dash, underscore; max 64 chars). */
export function assertSafeId(raw: string, label = 'id'): string {
  const cleaned = stripBidiAndControl(raw);
  if (!SAFE_ID_PATTERN.test(cleaned)) {
    fail('INVALID_INPUT', `Invalid ${label}: must match [a-zA-Z0-9_-] (1..64 chars)`);
  }
  return cleaned;
}

/** Validate non-empty sanitized text with bounded length. */
export function assertNonEmptyText(raw: string, label = 'text', maxLen = DEFAULT_MAX_TEXT_LEN): string {
  const cleaned = stripBidiAndControl(raw);
  if (cleaned.length === 0 || cleaned.length > maxLen) {
    fail('INVALID_INPUT', `${label} must be 1..${maxLen} characters`);
  }
  return cleaned;
}

/** Validate an ISO-8601 calendar date (YYYY-MM-DD). */
export function assertIsoDate(raw: string, label = 'date'): string {
  const cleaned = stripBidiAndControl(raw);
  if (!ISO_DATE_PATTERN.test(cleaned)) {
    fail('INVALID_INPUT', `Invalid ${label}: expected YYYY-MM-DD`);
  }
  const parsed = new Date(`${cleaned}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, ISO_DATE_LEN) !== cleaned) {
    fail('INVALID_INPUT', `Invalid calendar ${label}: ${cleaned}`);
  }
  return cleaned;
}

/** Validate supported tax year (2025 or 2026). */
export function assertTaxYear(year: number): TaxYear {
  if (year !== TAX_YEAR_2025 && year !== TAX_YEAR_2026) {
    fail('INVALID_INPUT', `Unsupported taxYear: ${year} (supported: 2025, 2026)`);
  }
  return year;
}

/** Validate a 2-letter uppercase US state/territory code. */
export function assertStateCode(raw: string, label = 'state'): string {
  const cleaned = stripBidiAndControl(raw).toUpperCase();
  if (!STATE_CODE_PATTERN.test(cleaned)) {
    fail('INVALID_INPUT', `Invalid ${label}: expected 2-letter state code`);
  }
  return cleaned;
}

/** Validate a positive safe integer. */
export function assertPositiveInt(value: number, label = 'value'): number {
  if (!Number.isFinite(value) || !Number.isSafeInteger(value) || value <= 0) {
    fail('INVALID_INPUT', `${label} must be a positive safe integer`);
  }
  return value;
}
