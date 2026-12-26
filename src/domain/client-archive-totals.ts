/**
 * Integer-cent W-3 and Form 1096 control totals for a client-file binder export.
 */
import { sumCents, type TaxYear } from '../core/index.ts';
import { buildW3Summary } from './forms.ts';
import type { EformsStore, FilingRecord, FormPayload, W3Summary } from './types.ts';

/** Masked Form 1096-style control totals for one client tax year. */
export interface Client1096Totals {
  readonly taxYear: TaxYear;
  readonly formCount: number;
  readonly federalIncomeTaxWithheldCents: number;
  readonly amountReportedCents: number;
}

function withheldCents(payload: FormPayload): number {
  return 'federalTaxWithheldCents' in payload ? payload.federalTaxWithheldCents : 0;
}

function primaryAmountCents(payload: FormPayload): number {
  if (payload.formType === '1099-NEC') return payload.nonemployeeCompCents;
  if (payload.formType === '1099-MISC') {
    return sumCents([
      payload.rentsCents,
      payload.royaltiesCents,
      payload.otherIncomeCents,
      payload.medicalHealthCents,
      payload.grossAttorneyCents,
    ]);
  }
  if (payload.formType === '1099-INT') return payload.interestIncomeCents;
  if (payload.formType === '1099-DIV') return payload.ordinaryDividendsCents;
  if (payload.formType === '1099-R') return payload.grossDistributionCents;
  if (payload.formType === '1099-K') return payload.grossAmountCents;
  if (payload.formType === '1098') return payload.mortgageInterestCents;
  return 0;
}

function activeIrisForms(forms: readonly FilingRecord[]): FilingRecord[] {
  return forms.filter((f) => f.status !== 'void' && f.payload.formType !== 'W-2');
}

/** Build Form 1096 control totals from a client's active IRIS forms. */
export function buildClient1096Totals(taxYear: TaxYear, forms: readonly FilingRecord[]): Client1096Totals {
  const iris = activeIrisForms(forms);
  return {
    taxYear,
    formCount: iris.length,
    federalIncomeTaxWithheldCents: sumCents(iris.map((f) => withheldCents(f.payload))),
    amountReportedCents: sumCents(iris.map((f) => primaryAmountCents(f.payload))),
  };
}

/** Build W-3 summaries for each client payer that issued W-2s in the tax year. */
export function buildClientW3Summaries(
  store: EformsStore,
  payerIds: readonly string[],
  taxYear: TaxYear,
): W3Summary[] {
  return payerIds
    .map((payerId) => buildW3Summary(store, payerId, taxYear))
    .filter((summary) => summary.w2Count > 0);
}
