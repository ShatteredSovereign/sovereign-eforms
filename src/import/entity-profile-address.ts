/**
 * Address, state, fiscal-year, and accounting parsers for sovereign.entity-profile.v1.
 */
import { fail, stripBidiAndControl } from '../core/index.ts';
import type { PostalAddress } from '../domain/types.ts';
import { asProfileObject, optionalProfileString } from './entity-profile-shape.ts';

const US_STATE_DC: ReadonlySet<string> = new Set(
  'AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' '),
);
const FY_MD = /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const FY_ISO = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const METHODS: ReadonlySet<string> = new Set(['cash', 'accrual', 'hybrid']);
const MIN_TAX_YEAR = 1900;
const MAX_TAX_YEAR = 2100;
const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** Canonical postal address exposed by the shared entity profile. */
export interface EntityProfileAddress {
  readonly line1: string;
  readonly line2?: string;
  readonly city?: string;
  readonly state?: string;
  readonly postalCode?: string;
  readonly country?: string;
}

/** Parsed address plus the original JSON value for round-trip writes. */
export interface ParsedProfileAddress {
  readonly canonical: EntityProfileAddress;
  readonly filing?: PostalAddress;
  readonly raw: unknown;
}

function optionalAddressField(src: Record<string, unknown>, keys: readonly string[]): string | undefined {
  for (const key of keys) {
    const value = optionalProfileString(src, key);
    if (value !== undefined) return value;
  }
  return undefined;
}

function addressFromObject(src: Record<string, unknown>, raw: unknown): ParsedProfileAddress {
  const line1 = optionalAddressField(src, ['line1', 'street']);
  const line2 = optionalProfileString(src, 'line2');
  const city = optionalProfileString(src, 'city');
  const state = optionalProfileString(src, 'state');
  const postalCode = optionalAddressField(src, ['postalCode', 'zip']);
  const country = optionalProfileString(src, 'country');
  if (line1 === undefined) fail('INVALID_INPUT', 'address.line1 is required');
  const canonical: EntityProfileAddress = {
    line1,
    ...(line2 !== undefined ? { line2 } : {}),
    ...(city !== undefined ? { city } : {}),
    ...(state !== undefined ? { state } : {}),
    ...(postalCode !== undefined ? { postalCode } : {}),
    ...(country !== undefined ? { country } : {}),
  };
  const filing = filingAddressFrom(canonical, undefined);
  return filing === undefined ? { canonical, raw } : { canonical, filing, raw };
}

/** Map a canonical address onto the eForms PostalAddress shape when complete. */
export function filingAddressFrom(
  canonical: EntityProfileAddress,
  fallbackState: string | undefined,
): PostalAddress | undefined {
  const state = canonical.state ?? fallbackState;
  if (canonical.city === undefined || state === undefined || canonical.postalCode === undefined) {
    return undefined;
  }
  return {
    street: canonical.line1,
    city: canonical.city,
    state,
    zip: canonical.postalCode,
    ...(canonical.country !== undefined ? { country: canonical.country } : {}),
  };
}

function addressFromString(raw: string): ParsedProfileAddress {
  const line1 = stripBidiAndControl(raw);
  if (line1.length === 0) fail('INVALID_INPUT', 'address must be a non-empty string');
  return { canonical: { line1 }, raw };
}

function hasFlatAddress(party: Record<string, unknown>): boolean {
  return party['street'] !== undefined || party['line1'] !== undefined || party['zip'] !== undefined
    || party['postalCode'] !== undefined;
}

/** Parse canonical, legacy, flat, or string addresses. */
export function readProfileAddress(party: unknown): ParsedProfileAddress | undefined {
  const obj = asProfileObject(party, 'entity-profile');
  const nested = obj['address'];
  if (typeof nested === 'string') return addressFromString(nested);
  if (nested !== undefined && nested !== null) {
    if (typeof nested !== 'object' || Array.isArray(nested)) {
      fail('INVALID_INPUT', 'address must be a string or object');
    }
    return addressFromObject(asProfileObject(nested, 'address'), nested);
  }
  if (hasFlatAddress(obj)) return addressFromObject(obj, undefined);
  return undefined;
}

function normalizeState(raw: string, label: string): string {
  const code = stripBidiAndControl(raw).toUpperCase();
  if (!US_STATE_DC.has(code)) fail('INVALID_INPUT', `${label} must be a 2-letter US state or DC code`);
  return code;
}

/** Read optional 2-letter state from state, filingState, or address.state. */
export function readProfileState(party: unknown, root: unknown, addressState: string | undefined): string | undefined {
  const raw = optionalProfileString(party, 'state')
    ?? optionalProfileString(root, 'state')
    ?? optionalProfileString(party, 'filingState')
    ?? optionalProfileString(root, 'filingState')
    ?? addressState;
  return raw === undefined ? undefined : normalizeState(raw, 'state');
}

function monthDay(raw: string): string {
  if (FY_MD.test(raw)) return raw;
  const iso = FY_ISO.exec(raw);
  if (iso !== null) return `${iso[2]}-${iso[3]}`;
  fail('INVALID_INPUT', 'fiscalYearEnd must be MM-DD or YYYY-MM-DD');
}

function dayBefore(md: string): string {
  const month = Number(md.slice(0, 2));
  const day = Number(md.slice(3, 5));
  if (day > 1) return `${md.slice(0, 2)}-${String(day - 1).padStart(2, '0')}`;
  const prevMonth = month === 1 ? 12 : month - 1;
  const prevDay = DAYS_IN_MONTH[prevMonth - 1] ?? 31;
  return `${String(prevMonth).padStart(2, '0')}-${String(prevDay).padStart(2, '0')}`;
}

/** Read fiscalYearEnd, defaulting to 12-31; fiscalYearStart maps to the day before. */
export function readFiscalYearEnd(party: unknown, root: unknown): string {
  const end = optionalProfileString(party, 'fiscalYearEnd') ?? optionalProfileString(root, 'fiscalYearEnd');
  if (end !== undefined) return monthDay(end);
  const start = optionalProfileString(party, 'fiscalYearStart') ?? optionalProfileString(root, 'fiscalYearStart');
  if (start !== undefined) return dayBefore(monthDay(start));
  return '12-31';
}

/** Read accountingMethod, accepting accountingBasis; default accrual. */
export function readAccountingMethod(party: unknown, root: unknown): 'cash' | 'accrual' | 'hybrid' {
  const raw = optionalProfileString(party, 'accountingMethod')
    ?? optionalProfileString(root, 'accountingMethod')
    ?? optionalProfileString(party, 'accountingBasis')
    ?? optionalProfileString(root, 'accountingBasis');
  if (raw === undefined) return 'accrual';
  const method = raw.toLowerCase();
  if (!METHODS.has(method)) fail('INVALID_INPUT', 'accountingMethod must be cash, accrual, or hybrid');
  return method as 'cash' | 'accrual' | 'hybrid';
}

/** Read optional taxYear integer in 1900–2100. */
export function readTaxYear(party: unknown, root: unknown): number | undefined {
  const partyObj = asProfileObject(party, 'entity-profile');
  const rootObj = asProfileObject(root, 'entity-profile');
  const value = partyObj['taxYear'] ?? rootObj['taxYear'];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < MIN_TAX_YEAR || value > MAX_TAX_YEAR) {
    fail('INVALID_INPUT', 'taxYear must be an integer from 1900 to 2100');
  }
  return value;
}
