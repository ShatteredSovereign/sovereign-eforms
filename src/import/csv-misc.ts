/**
 * Form 1099-MISC CSV row builder for Sovereign eForms client imports.
 */
import { parseMoneyToCents } from '../core/index.ts';
import type { Form1099MiscPayload } from '../domain/index.ts';
import { cell, optionalMoney, requiredMoney } from './csv-w2.ts';

/** Build a Form 1099-MISC payload from explicit box columns or fallback amount + payment_category. */
export function buildMiscPayload(row: readonly string[], idx: ReadonlyMap<string, number>): Form1099MiscPayload {
  const stateCode = cell(row, idx, 'state_code');
  const stateTax = cell(row, idx, 'state_tax');
  let rentsCents = optionalMoney(row, idx, 'rents');
  const royaltiesCents = optionalMoney(row, idx, 'royalties');
  const otherIncomeCents = optionalMoney(row, idx, 'other_income');
  let medicalHealthCents = optionalMoney(row, idx, 'medical_health') || optionalMoney(row, idx, 'medical');
  let grossAttorneyCents = optionalMoney(row, idx, 'gross_attorney');
  const hasExplicitBox = rentsCents + royaltiesCents + otherIncomeCents + medicalHealthCents + grossAttorneyCents > 0;
  if (!hasExplicitBox) {
    const fallback = requiredMoney(row, idx, 'amount');
    const cat = cell(row, idx, 'payment_category').toLowerCase();
    if (cat === 'attorneys_fees') grossAttorneyCents = fallback;
    else if (cat === 'medical') medicalHealthCents = fallback;
    else rentsCents = fallback;
  }
  return {
    formType: '1099-MISC',
    rentsCents,
    royaltiesCents,
    otherIncomeCents,
    medicalHealthCents,
    grossAttorneyCents,
    federalTaxWithheldCents: optionalMoney(row, idx, 'fed_tax'),
    ...(stateCode.length > 0 ? { stateCode } : {}),
    ...(stateTax.length > 0 ? { stateTaxWithheldCents: parseMoneyToCents(stateTax) } : {}),
  };
}
