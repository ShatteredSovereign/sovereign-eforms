/**
 * Exact integer-cent to IRS decimal formatting (FM-023, FM-029).
 * Never uses parseFloat or toFixed.
 */
import { assertNonNegativeCents, fail, formatCentsDecimal } from '../core/index.ts';
import { xmlTag } from './iris-escape.ts';
import { IRS_AMOUNT_PATTERN } from './iris-schema.ts';

/** Format non-negative integer cents as an IRS USDecimalAmountNNType string. */
export function formatIrisAmount(cents: number, label = 'amount'): string {
  if (!Number.isFinite(cents)) {
    fail('INVALID_INPUT', `${label} must be a finite integer cent amount`);
  }
  const safe = assertNonNegativeCents(cents, label);
  const formatted = formatCentsDecimal(safe);
  if (!IRS_AMOUNT_PATTERN.test(formatted)) {
    fail('INVARIANT_VIOLATION', `${label} is not a valid IRS decimal amount`);
  }
  return formatted;
}

/** Emit an IRS amount element from integer cents. */
export function amtTag(name: string, cents: number): string {
  return xmlTag(name, formatIrisAmount(cents, name));
}

/** Emit an IRS amount element only when the cent value is greater than zero. */
export function amtTagIfPositive(name: string, cents: number): string {
  if (cents === 0) return '';
  return amtTag(name, cents);
}
