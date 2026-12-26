/**
 * CSV cell readers and W-2 payload mapping for QuickBooks/Sage imports.
 */
import { fail, parseMoneyToCents } from '../core/index.ts';
import type { FormW2Payload } from '../domain/index.ts';

/** Read a trimmed CSV cell, returning empty string when the column is absent. */
export function cell(row: readonly string[], idx: ReadonlyMap<string, number>, key: string): string {
  const pos = idx.get(key);
  return pos === undefined ? '' : (row[pos] ?? '').trim();
}

/** Require a non-empty CSV cell. */
export function requireCell(row: readonly string[], idx: ReadonlyMap<string, number>, key: string): string {
  const value = cell(row, idx, key);
  if (value.length === 0) fail('INVALID_INPUT', `CSV row is missing required field: ${key}`);
  return value;
}

/** Parse an optional money cell, defaulting a blank value to zero cents. */
export function optionalMoney(row: readonly string[], idx: ReadonlyMap<string, number>, key: string): number {
  const raw = cell(row, idx, key);
  return raw.length === 0 ? 0 : parseMoneyToCents(raw);
}

/** Parse a required money cell into integer cents. */
export function requiredMoney(row: readonly string[], idx: ReadonlyMap<string, number>, key: string): number {
  return parseMoneyToCents(requireCell(row, idx, key));
}

function wagesOrOverride(row: readonly string[], idx: ReadonlyMap<string, number>, key: string, wages: number): number {
  return cell(row, idx, key).length > 0 ? requiredMoney(row, idx, key) : wages;
}

/** Map one CSV row onto a W-2 payload, defaulting SS/Medicare wages to Box 1. */
export function buildW2Payload(row: readonly string[], idx: ReadonlyMap<string, number>): FormW2Payload {
  const wages = requiredMoney(row, idx, 'wages');
  const stateCode = cell(row, idx, 'state_code');
  const stateTax = cell(row, idx, 'state_tax');
  return {
    formType: 'W-2',
    wagesTipsOtherCents: wages,
    federalIncomeTaxWithheldCents: optionalMoney(row, idx, 'fed_tax'),
    socialSecurityWagesCents: wagesOrOverride(row, idx, 'ss_wages', wages),
    socialSecurityTaxWithheldCents: optionalMoney(row, idx, 'ss_tax'),
    medicareWagesCents: wagesOrOverride(row, idx, 'medicare_wages', wages),
    medicareTaxWithheldCents: optionalMoney(row, idx, 'medicare_tax'),
    socialSecurityTipsCents: 0,
    allocatedTipsCents: 0,
    dependentCareBenefitsCents: 0,
    nonqualifiedPlansCents: 0,
    box12: [],
    statutoryEmployee: false,
    retirementPlan: false,
    thirdPartySickPay: false,
    ...(stateCode.length > 0 ? { stateCode, stateWagesCents: wages } : {}),
    ...(stateTax.length > 0 ? { stateIncomeTaxCents: parseMoneyToCents(stateTax) } : {}),
  };
}
