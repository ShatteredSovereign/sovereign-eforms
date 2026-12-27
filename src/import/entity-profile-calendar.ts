/**
 * State, fiscal-year, accounting-method, and tax-year parsers for entity profiles.
 */
import { fail, stripBidiAndControl } from '../core/index.ts';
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
