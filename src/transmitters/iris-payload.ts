/**
 * Zero-amount copies of 1099/1098 payloads for Pub 5718 2-step / void corrections.
 */
import { fail } from '../core/index.ts';
import type { FormPayload } from '../domain/index.ts';

function zeroNec(p: Extract<FormPayload, { formType: '1099-NEC' }>): FormPayload {
  return { ...p, nonemployeeCompCents: 0, federalTaxWithheldCents: 0, ...(p.stateTaxWithheldCents !== undefined ? { stateTaxWithheldCents: 0 } : {}), ...(p.stateIncomeCents !== undefined ? { stateIncomeCents: 0 } : {}) };
}

function zeroMisc(p: Extract<FormPayload, { formType: '1099-MISC' }>): FormPayload {
  return { ...p, rentsCents: 0, royaltiesCents: 0, otherIncomeCents: 0, medicalHealthCents: 0, grossAttorneyCents: 0, federalTaxWithheldCents: 0, ...(p.stateTaxWithheldCents !== undefined ? { stateTaxWithheldCents: 0 } : {}) };
}

function zeroInt(p: Extract<FormPayload, { formType: '1099-INT' }>): FormPayload {
  return { ...p, interestIncomeCents: 0, earlyWithdrawalPenaltyCents: 0, federalTaxWithheldCents: 0, taxExemptInterestCents: 0, ...(p.stateTaxWithheldCents !== undefined ? { stateTaxWithheldCents: 0 } : {}) };
}

function zeroDiv(p: Extract<FormPayload, { formType: '1099-DIV' }>): FormPayload {
  return { ...p, ordinaryDividendsCents: 0, qualifiedDividendsCents: 0, totalCapitalGainCents: 0, federalTaxWithheldCents: 0, ...(p.stateTaxWithheldCents !== undefined ? { stateTaxWithheldCents: 0 } : {}) };
}

function zeroR(p: Extract<FormPayload, { formType: '1099-R' }>): FormPayload {
  return { ...p, grossDistributionCents: 0, taxableAmountCents: 0, federalTaxWithheldCents: 0, ...(p.stateTaxWithheldCents !== undefined ? { stateTaxWithheldCents: 0 } : {}) };
}

function zeroK(p: Extract<FormPayload, { formType: '1099-K' }>): FormPayload {
  return { ...p, grossAmountCents: 0, cardNotPresentCents: 0, federalTaxWithheldCents: 0, ...(p.stateTaxWithheldCents !== undefined ? { stateTaxWithheldCents: 0 } : {}) };
}

function zero1098(p: Extract<FormPayload, { formType: '1098' }>): FormPayload {
  return { ...p, mortgageInterestCents: 0, outstandingPrincipalCents: 0, mortgageInsuranceCents: 0, pointsPaidCents: 0, propertyTaxCents: 0 };
}

/** Return a copy of an IRIS form payload with all reported amounts set to zero. */
export function zeroFormPayload(payload: FormPayload): FormPayload {
  if (payload.formType === '1099-NEC') return zeroNec(payload);
  if (payload.formType === '1099-MISC') return zeroMisc(payload);
  if (payload.formType === '1099-INT') return zeroInt(payload);
  if (payload.formType === '1099-DIV') return zeroDiv(payload);
  if (payload.formType === '1099-R') return zeroR(payload);
  if (payload.formType === '1099-K') return zeroK(payload);
  if (payload.formType === '1098') return zero1098(payload);
  fail('INVALID_INPUT', `Cannot zero unsupported IRIS formType: ${payload.formType}`);
}
