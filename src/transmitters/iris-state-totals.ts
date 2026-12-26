/**
 * FormNNNNTotalByStateGrp builders required when CFSFElectionStateCd is present.
 * SHAREDIRFORM022: CF/SF election requires at least one TotalByStateGrp. CPA REVIEW ITEM.
 */
import { sumCents } from '../core/index.ts';
import type { FilingRecord, PayerRecord } from '../domain/index.ts';
import { xmlTag } from './iris-escape.ts';
import { amtTag } from './iris-money.ts';
import { cfsfElectionState } from './iris-state.ts';
import { payloadsFor, totalFederalWithheldCents } from './iris-sum.ts';

const STATE_TOTAL_TAG: ReadonlyMap<string, string> = new Map([
  ['1099NEC', 'Form1099NECTotalByStateGrp'],
  ['1099MISC', 'Form1099MISCTotalByStateGrp'],
  ['1099INT', 'Form1099INTTotalByStateGrp'],
  ['1099DIV', 'Form1099DIVTotalByStateGrp'],
  ['1099R', 'Form1099RTotalByStateGrp'],
  ['1099K', 'Form1099KTotalByStateGrp'],
]);

function stateTaxCents(form: FilingRecord): number {
  const p = form.payload;
  return 'stateTaxWithheldCents' in p ? p.stateTaxWithheldCents : 0;
}

function groupByCfsf(payer: PayerRecord, forms: readonly FilingRecord[]): Map<string, FilingRecord[]> {
  const groups = new Map<string, FilingRecord[]>();
  for (const form of forms) {
    const st = cfsfElectionState(payer, form);
    if (st === undefined) continue;
    const list = groups.get(st) ?? [];
    list.push(form);
    groups.set(st, list);
  }
  return groups;
}

function miscStateAmts(forms: readonly FilingRecord[]): string {
  const rows = payloadsFor(forms, '1099-MISC');
  return [
    amtTag('RentAmt', sumCents(rows.map((r) => r.rentsCents))),
    amtTag('RoyaltyAmt', sumCents(rows.map((r) => r.royaltiesCents))),
    amtTag('OtherIncomeAmt', sumCents(rows.map((r) => r.otherIncomeCents))),
    amtTag('MedicalHealthCarePaymentsAmt', sumCents(rows.map((r) => r.medicalHealthCents))),
    amtTag('AttorneyGrossProceedsPaidAmt', sumCents(rows.map((r) => r.grossAttorneyCents))),
  ].join('');
}

function primaryStateAmt(forms: readonly FilingRecord[]): string {
  const t = forms[0]?.payload.formType;
  if (t === '1099-NEC') return amtTag('NonemployeeCompensationAmt', sumCents(payloadsFor(forms, '1099-NEC').map((r) => r.nonemployeeCompCents)));
  if (t === '1099-MISC') return miscStateAmts(forms);
  if (t === '1099-INT') return amtTag('InterestIncomeAmt', sumCents(payloadsFor(forms, '1099-INT').map((r) => r.interestIncomeCents)));
  if (t === '1099-DIV') return amtTag('TotalOrdinaryDividendsAmt', sumCents(payloadsFor(forms, '1099-DIV').map((r) => r.ordinaryDividendsCents)));
  if (t === '1099-R') return amtTag('GrossDistributionAmt', sumCents(payloadsFor(forms, '1099-R').map((r) => r.grossDistributionCents)));
  return amtTag('GrossAmt', sumCents(payloadsFor(forms, '1099-K').map((r) => r.grossAmountCents)));
}

function renderOneState(tag: string, state: string, forms: readonly FilingRecord[]): string {
  return [
    `<${tag}>`,
    xmlTag('StateAbbreviationCd', state),
    xmlTag('TotalReportedRcpntFormCnt', String(forms.length)),
    amtTag('FederalIncomeTaxWithheldAmt', totalFederalWithheldCents(forms)),
    amtTag('StateTaxWithheldAmt', sumCents(forms.map(stateTaxCents))),
    primaryStateAmt(forms),
    `</${tag}>`,
  ].join('');
}

/** Render CF/SF TotalByStateGrp blocks for one submission. */
export function renderStateTotals(formTypeCd: string, payer: PayerRecord, forms: readonly FilingRecord[]): string {
  const tag = STATE_TOTAL_TAG.get(formTypeCd);
  if (tag === undefined) return '';
  const groups = groupByCfsf(payer, forms);
  return [...groups.keys()].sort().map((st) => renderOneState(tag, st, groups.get(st) ?? [])).join('');
}
