/**
 * EIN / SSN / ITIN validation, masking, and IRC §3406 backup withholding governance.
 * Raw TINs must never leak into logs, audit trails, or UI summaries.
 */
import { fail, stripBidiAndControl } from '../core/index.ts';
import type { TinType, W9Status } from './types.ts';

const NINE_DIGITS = /^\d{9}$/;
const SSN_ITIN_FORMAT = /^(?:\d{9}|\d{3}-\d{2}-\d{4})$/;
const EIN_FORMAT = /^(?:\d{9}|\d{2}-\d{7})$/;
const ALL_ZEROS = '000000000';
const IRS_TEST_TIN_PREFIX = '000';
const MAX_VALID_SSN_AREA = 900;
const ITIN_MIN_GROUP = 50;
const INVALID_ITIN_GROUPS: ReadonlySet<number> = new Set([66, 89]);
const TIN_LAST4_START = 5;
const EIN_PREFIX_LEN = 2;
const SSN_AREA_LEN = 3;
const INVALID_SSN_AREAS: ReadonlySet<string> = new Set(['000', '666']);
const INVALID_EIN_PREFIXES: ReadonlySet<string> = new Set([
  '00', '07', '08', '09', '17', '18', '19', '28', '29',
  '49', '69', '70', '78', '79', '89', '96', '97',
]);
const RAW_TIN_REGEX = /\b(?:\d{3}-\d{2}-\d{4}|\d{2}-\d{7})\b/g;

/** Validation outcome carrying normalized digits, masked display string, and failure reason. */
export interface TinValidationResult {
  readonly valid: boolean;
  readonly digits: string;
  readonly formatted: string;
  readonly masked: string;
  readonly reason?: string;
}

/** Strip formatting and bidi/control characters, returning digits only. */
export function normalizeTinDigits(raw: string): string {
  return stripBidiAndControl(raw).replaceAll('-', '').replaceAll(' ', '');
}

/** Mask a 9-digit TIN for safe display in logs, UI, and CLI stdout. */
export function maskTin(raw: string, tinType: TinType): string {
  const digits = normalizeTinDigits(raw);
  if (!NINE_DIGITS.test(digits)) {
    return tinType === 'EIN' ? '**-*******' : '***-**-****';
  }
  const last4 = digits.slice(TIN_LAST4_START);
  return tinType === 'EIN' ? `**-***${last4}` : `***-**-${last4}`;
}

/** Format a valid 9-digit TIN with canonical IRS/SSA hyphenation. */
export function formatTin(digits: string, tinType: TinType): string {
  if (!NINE_DIGITS.test(digits)) {
    fail('TIN_INVALID', 'TIN must contain exactly 9 digits');
  }
  return tinType === 'EIN'
    ? `${digits.slice(0, EIN_PREFIX_LEN)}-${digits.slice(EIN_PREFIX_LEN)}`
    : `${digits.slice(0, SSN_AREA_LEN)}-${digits.slice(SSN_AREA_LEN, TIN_LAST4_START)}-${digits.slice(TIN_LAST4_START)}`;
}

function validateSsnDigits(digits: string): string | undefined {
  const area = digits.slice(0, SSN_AREA_LEN);
  const group = digits.slice(SSN_AREA_LEN, TIN_LAST4_START);
  const serial = digits.slice(TIN_LAST4_START);
  if (INVALID_SSN_AREAS.has(area) || Number(area) >= MAX_VALID_SSN_AREA) return 'Invalid SSN area number';
  if (group === '00' || serial === '0000') return 'Invalid SSN group or serial number';
  return undefined;
}

function validateItinDigits(digits: string): string | undefined {
  if (!digits.startsWith('9')) return 'ITIN must start with 9';
  const group = Number(digits.slice(SSN_AREA_LEN, TIN_LAST4_START));
  if (group < ITIN_MIN_GROUP || INVALID_ITIN_GROUPS.has(group)) return 'Invalid ITIN middle digits';
  if (digits.slice(TIN_LAST4_START) === '0000') return 'Invalid ITIN serial number';
  return undefined;
}

function validateEinDigits(digits: string): string | undefined {
  if (digits.startsWith(IRS_TEST_TIN_PREFIX)) return undefined;
  const prefix = digits.slice(0, EIN_PREFIX_LEN);
  if (INVALID_EIN_PREFIXES.has(prefix)) return `Invalid IRS EIN prefix: ${prefix}`;
  return undefined;
}

function formatPatternFor(tinType: TinType): RegExp {
  return tinType === 'EIN' ? EIN_FORMAT : SSN_ITIN_FORMAT;
}

/** Accept 9 digits or canonical IRS hyphenation; reject other TIN spellings. */
export function assertTinInputFormat(raw: string, tinType: TinType): string {
  const cleaned = stripBidiAndControl(raw);
  if (!formatPatternFor(tinType).test(cleaned)) {
    fail('TIN_INVALID', `${tinType} must be 9 digits or canonical IRS hyphenation`);
  }
  const digits = cleaned.replaceAll('-', '');
  if (digits === ALL_ZEROS) fail('TIN_INVALID', `${tinType} cannot be all zeros`);
  return digits;
}

/** True when a 9-digit issuer TIN is an IRS SMF027 test TIN (`000` prefix). */
export function isIrsTestIssuerTin(raw: string): boolean {
  return normalizeTinDigits(raw).startsWith(IRS_TEST_TIN_PREFIX);
}

/** Validate an EIN, SSN, or ITIN without throwing. */
export function validateTin(raw: string, tinType: TinType): TinValidationResult {
  const digits = normalizeTinDigits(raw);
  const masked = maskTin(digits, tinType);
  if (!NINE_DIGITS.test(digits)) {
    return { valid: false, digits, formatted: masked, masked, reason: 'TIN must be exactly 9 digits' };
  }
  if (digits === ALL_ZEROS) {
    return { valid: false, digits, formatted: masked, masked, reason: 'TIN cannot be all zeros' };
  }
  const reason =
    tinType === 'EIN'
      ? validateEinDigits(digits)
      : tinType === 'ITIN'
        ? validateItinDigits(digits)
        : validateSsnDigits(digits);
  if (reason !== undefined) {
    return { valid: false, digits, formatted: masked, masked, reason };
  }
  return { valid: true, digits, formatted: formatTin(digits, tinType), masked };
}

/** Determine whether IRC §3406 24% backup withholding is required for a payee. */
export function requiresBackupWithholding(w9Status: W9Status, tinValid: boolean): boolean {
  return !tinValid || w9Status !== 'verified';
}

/** Scrub any raw hyphenated SSN/EIN patterns from free-form log or audit text. */
export function sanitizeLogText(raw: string): string {
  return stripBidiAndControl(raw).replace(RAW_TIN_REGEX, (match) =>
    match[2] === '-' ? `**-***${match.slice(-4)}` : `***-**-${match.slice(-4)}`,
  );
}
