/**
 * Integer-cent control totals for IRIS submission headers and Form 1096 summaries.
 */
import { sumCents } from '../core/index.ts';
import type { FilingRecord, FormPayload } from '../domain/index.ts';

/** Collect typed payloads for one IRIS form type. */
export function payloadsFor<T extends FormPayload['formType']>(
  forms: readonly FilingRecord[],
  formType: T,
): Extract<FormPayload, { formType: T }>[] {
  return forms.filter((f) => f.payload.formType === formType).map((f) => f.payload as Extract<FormPayload, { formType: T }>);
}

/** Federal income tax withheld across a mixed 1099 batch (1098 has none). */
export function totalFederalWithheldCents(forms: readonly FilingRecord[]): number {
  return sumCents(forms.map((f) => ('federalTaxWithheldCents' in f.payload ? f.payload.federalTaxWithheldCents : 0)));
}

/** Primary reported amount used by the Form 1096 control sheet. */
export function primaryAmountCents(payload: FormPayload): number {
  if (payload.formType === '1099-NEC') return payload.nonemployeeCompCents;
  if (payload.formType === '1099-MISC') {
    return sumCents([payload.rentsCents, payload.royaltiesCents, payload.otherIncomeCents, payload.medicalHealthCents, payload.grossAttorneyCents]);
  }
  if (payload.formType === '1099-INT') return payload.interestIncomeCents;
  if (payload.formType === '1099-DIV') return payload.ordinaryDividendsCents;
  if (payload.formType === '1099-R') return payload.grossDistributionCents;
  if (payload.formType === '1099-K') return payload.grossAmountCents;
  if (payload.formType === '1098') return payload.mortgageInterestCents;
  return 0;
}
