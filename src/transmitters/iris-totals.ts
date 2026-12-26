/**
 * IRSubmission1FormTotals builders that tie submission header amounts to record sums.
 */
import { sumCents } from '../core/index.ts';
import type { FilingRecord, PayerRecord } from '../domain/index.ts';
import { amtTag } from './iris-money.ts';
import { IRIS_FORM_TOTAL_TAG } from './iris-schema.ts';
import { renderStateTotals } from './iris-state-totals.ts';
import { payloadsFor } from './iris-sum.ts';

function wrapTotal(formTypeCd: string, inner: string): string {
  const tag = IRIS_FORM_TOTAL_TAG.get(formTypeCd);
  if (tag === undefined) return '';
  return `<${tag}>${inner}</${tag}>`;
}

function necTotals(forms: readonly FilingRecord[]): string {
  const rows = payloadsFor(forms, '1099-NEC');
  return wrapTotal('1099NEC', [
    amtTag('FederalIncomeTaxWithheldAmt', sumCents(rows.map((r) => r.federalTaxWithheldCents))),
    amtTag('NonemployeeCompensationAmt', sumCents(rows.map((r) => r.nonemployeeCompCents))),
  ].join(''));
}

function miscTotals(forms: readonly FilingRecord[]): string {
  const rows = payloadsFor(forms, '1099-MISC');
  return wrapTotal('1099MISC', [
    amtTag('FederalIncomeTaxWithheldAmt', sumCents(rows.map((r) => r.federalTaxWithheldCents))),
    amtTag('RentAmt', sumCents(rows.map((r) => r.rentsCents))),
    amtTag('RoyaltyAmt', sumCents(rows.map((r) => r.royaltiesCents))),
    amtTag('OtherIncomeAmt', sumCents(rows.map((r) => r.otherIncomeCents))),
    amtTag('MedicalHealthCarePaymentsAmt', sumCents(rows.map((r) => r.medicalHealthCents))),
    amtTag('AttorneyGrossProceedsPaidAmt', sumCents(rows.map((r) => r.grossAttorneyCents))),
  ].join(''));
}

function intTotals(forms: readonly FilingRecord[]): string {
  const rows = payloadsFor(forms, '1099-INT');
  return wrapTotal('1099INT', [
    amtTag('InterestIncomeAmt', sumCents(rows.map((r) => r.interestIncomeCents))),
    amtTag('EarlyWithdrawalPenaltyAmt', sumCents(rows.map((r) => r.earlyWithdrawalPenaltyCents))),
    amtTag('FederalIncomeTaxWithheldAmt', sumCents(rows.map((r) => r.federalTaxWithheldCents))),
    amtTag('TaxExemptInterestAmt', sumCents(rows.map((r) => r.taxExemptInterestCents))),
  ].join(''));
}

function divTotals(forms: readonly FilingRecord[]): string {
  const rows = payloadsFor(forms, '1099-DIV');
  return wrapTotal('1099DIV', [
    amtTag('FederalIncomeTaxWithheldAmt', sumCents(rows.map((r) => r.federalTaxWithheldCents))),
    amtTag('TotalOrdinaryDividendsAmt', sumCents(rows.map((r) => r.ordinaryDividendsCents))),
    amtTag('QualifiedDividendsAmt', sumCents(rows.map((r) => r.qualifiedDividendsCents))),
    amtTag('TotalCapitalDistributionsAmt', sumCents(rows.map((r) => r.totalCapitalGainCents))),
  ].join(''));
}

function rTotals(forms: readonly FilingRecord[]): string {
  const rows = payloadsFor(forms, '1099-R');
  return wrapTotal('1099R', [
    amtTag('FederalIncomeTaxWithheldAmt', sumCents(rows.map((r) => r.federalTaxWithheldCents))),
    amtTag('GrossDistributionAmt', sumCents(rows.map((r) => r.grossDistributionCents))),
    amtTag('TaxableAmt', sumCents(rows.map((r) => r.taxableAmountCents))),
  ].join(''));
}

function kTotals(forms: readonly FilingRecord[]): string {
  const rows = payloadsFor(forms, '1099-K');
  return wrapTotal('1099K', [
    amtTag('FederalIncomeTaxWithheldAmt', sumCents(rows.map((r) => r.federalTaxWithheldCents))),
    amtTag('GrossAmt', sumCents(rows.map((r) => r.grossAmountCents))),
    amtTag('CardNotPresentTransAmt', sumCents(rows.map((r) => r.cardNotPresentCents))),
  ].join(''));
}

function form1098Totals(forms: readonly FilingRecord[]): string {
  const rows = payloadsFor(forms, '1098');
  return wrapTotal('1098', [
    amtTag('MortgageInterestReceivedAmt', sumCents(rows.map((r) => r.mortgageInterestCents))),
    amtTag('OutstandingMortgPrincipalAmt', sumCents(rows.map((r) => r.outstandingPrincipalCents))),
    amtTag('MortgageInsurancePremiumsAmt', sumCents(rows.map((r) => r.mortgageInsuranceCents))),
    amtTag('PrinResPurchasePointsPaidAmt', sumCents(rows.map((r) => r.pointsPaidCents))),
  ].join(''));
}

const TOTAL_RENDERERS: ReadonlyMap<string, (forms: readonly FilingRecord[]) => string> = new Map([
  ['1099NEC', necTotals],
  ['1099MISC', miscTotals],
  ['1099INT', intTotals],
  ['1099DIV', divTotals],
  ['1099R', rTotals],
  ['1099K', kTotals],
  ['1098', form1098Totals],
]);

/** Render IRSubmission1FormTotals for one form-type submission, including CF/SF state totals. */
export function renderSubmissionTotals(formTypeCd: string, forms: readonly FilingRecord[], payer: PayerRecord): string {
  const renderer = TOTAL_RENDERERS.get(formTypeCd);
  if (renderer === undefined) return '';
  return `<IRSubmission1FormTotals>${renderer(forms)}${renderStateTotals(formTypeCd, payer, forms)}</IRSubmission1FormTotals>`;
}
