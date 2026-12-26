/**
 * Exact integer-cent money arithmetic (FM-023 & FM-029).
 * All monetary amounts are represented as safe integer cents (minor units).
 */
import { fail } from './errors.ts';

const MONEY_PATTERN = /^(-)?\$?(\d+)(?:\.(\d{1,2}))?$/;
const CENTS_PER_DOLLAR = 100;
const BACKUP_WITHHOLDING_BPS = 2400;
const BPS_SCALE = 10_000;
const HALF_BPS = 5_000;

/** Assert that a value is a safe integer cent amount. */
export function assertCents(value: number, label = 'amount'): number {
  if (!Number.isFinite(value) || !Number.isSafeInteger(value)) {
    fail('INVALID_INPUT', `${label} must be a safe integer in cents`);
  }
  return value;
}

/** Assert that a cent amount is non-negative (>= 0). */
export function assertNonNegativeCents(value: number, label = 'amount'): number {
  assertCents(value, label);
  if (value < 0) {
    fail('INVALID_INPUT', `${label} cannot be negative`);
  }
  return value;
}

/** Parse a decimal currency string (e.g. "1250.50", "$600", "-10.25") into exact integer cents. */
export function parseMoneyToCents(raw: string): number {
  const trimmed = raw.trim().replaceAll(',', '');
  const match = MONEY_PATTERN.exec(trimmed);
  if (match === null) {
    fail('INVALID_INPUT', `Invalid currency string: "${raw}"`);
  }
  const negative = match[1] === '-';
  const dollars = Number(match[2]);
  const fracPart = (match[3] ?? '').padEnd(2, '0');
  const cents = dollars * CENTS_PER_DOLLAR + Number(fracPart);
  return assertCents(negative ? -cents : cents, 'parsed money');
}

function formatThousands(digits: string): string {
  const out: string[] = [];
  for (let i = digits.length; i > 0; i -= 3) {
    const start = Math.max(0, i - 3);
    out.push(digits.slice(start, i));
  }
  return out.reverse().join(',');
}

/** Format integer cents as human currency (e.g. "$1,234.50" or "-$12.05"). */
export function formatCents(cents: number): string {
  assertCents(cents, 'cents');
  const negative = cents < 0;
  const abs = Math.abs(cents);
  const dollars = Math.floor(abs / CENTS_PER_DOLLAR);
  const rem = String(abs % CENTS_PER_DOLLAR).padStart(2, '0');
  return `${negative ? '-' : ''}$${formatThousands(String(dollars))}.${rem}`;
}

/** Format integer cents as plain decimal string for XML/CSV (e.g. "1234.50"). */
export function formatCentsDecimal(cents: number): string {
  assertCents(cents, 'cents');
  const negative = cents < 0;
  const abs = Math.abs(cents);
  const dollars = Math.floor(abs / CENTS_PER_DOLLAR);
  const rem = String(abs % CENTS_PER_DOLLAR).padStart(2, '0');
  return `${negative ? '-' : ''}${dollars}.${rem}`;
}

/** Sum integer cent values with safe-integer overflow checks. */
export function sumCents(values: readonly number[]): number {
  let total = 0;
  for (const v of values) {
    total = assertCents(total + assertCents(v, 'sum element'), 'sum total');
  }
  return total;
}

/** Compute IRC §3406 24% backup withholding in integer cents using exact half-up rounding. */
export function computeBackupWithholdingCents(grossCents: number): number {
  assertNonNegativeCents(grossCents, 'grossCents');
  const numerator = grossCents * BACKUP_WITHHOLDING_BPS + HALF_BPS;
  return assertCents(Math.floor(numerator / BPS_SCALE), 'backupWithholdingCents');
}
