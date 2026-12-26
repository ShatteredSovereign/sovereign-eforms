/**
 * IRIS Form1099NECDetail, Form1099MISCDetail, Form1099INTDetail, Form1099DIVDetail bodies.
 */
import type {
  Form1099DivPayload,
  Form1099IntPayload,
  Form1099MiscPayload,
  Form1099NecPayload,
} from '../domain/index.ts';
import { xmlInd } from './iris-escape.ts';
import { amtTagIfPositive } from './iris-money.ts';
import { renderRecordLead, type IrisRecordContext } from './iris-record.ts';
import { renderStateLocalTaxGrp } from './iris-state.ts';

function wrap(tag: string, inner: string): string {
  return `<${tag}>${inner}</${tag}>`;
}

/** Render Form1099NECDetail. */
export function renderNecDetail(ctx: IrisRecordContext, p: Form1099NecPayload): string {
  return wrap('Form1099NECDetail', [
    renderRecordLead(ctx),
    xmlInd('SecondTINNoticeInd', false),
    amtTagIfPositive('NonemployeeCompensationAmt', p.nonemployeeCompCents),
    xmlInd('DirectSaleAboveThresholdInd', false),
    amtTagIfPositive('FederalIncomeTaxWithheldAmt', p.federalTaxWithheldCents),
    renderStateLocalTaxGrp(ctx.form),
  ].join(''));
}

/** Render Form1099MISCDetail. */
export function renderMiscDetail(ctx: IrisRecordContext, p: Form1099MiscPayload): string {
  return wrap('Form1099MISCDetail', [
    renderRecordLead(ctx),
    xmlInd('SecondTINNoticeInd', false),
    xmlInd('FATCAFilingRequirementInd', false),
    amtTagIfPositive('RentAmt', p.rentsCents),
    amtTagIfPositive('RoyaltyAmt', p.royaltiesCents),
    amtTagIfPositive('OtherIncomeAmt', p.otherIncomeCents),
    amtTagIfPositive('FederalIncomeTaxWithheldAmt', p.federalTaxWithheldCents),
    amtTagIfPositive('MedicalHealthCarePaymentsAmt', p.medicalHealthCents),
    xmlInd('DirectSaleAboveThresholdInd', false),
    amtTagIfPositive('AttorneyGrossProceedsPaidAmt', p.grossAttorneyCents),
    renderStateLocalTaxGrp(ctx.form),
  ].join(''));
}

/** Render Form1099INTDetail. */
export function renderIntDetail(ctx: IrisRecordContext, p: Form1099IntPayload): string {
  return wrap('Form1099INTDetail', [
    renderRecordLead(ctx),
    xmlInd('SecondTINNoticeInd', false),
    xmlInd('FATCAFilingRequirementInd', false),
    amtTagIfPositive('InterestIncomeAmt', p.interestIncomeCents),
    amtTagIfPositive('EarlyWithdrawalPenaltyAmt', p.earlyWithdrawalPenaltyCents),
    amtTagIfPositive('FederalIncomeTaxWithheldAmt', p.federalTaxWithheldCents),
    amtTagIfPositive('TaxExemptInterestAmt', p.taxExemptInterestCents),
    renderStateLocalTaxGrp(ctx.form),
  ].join(''));
}

/** Render Form1099DIVDetail. */
export function renderDivDetail(ctx: IrisRecordContext, p: Form1099DivPayload): string {
  return wrap('Form1099DIVDetail', [
    renderRecordLead(ctx),
    xmlInd('FATCAFilingRequirementInd', false),
    xmlInd('SecondTINNoticeInd', false),
    amtTagIfPositive('TotalOrdinaryDividendsAmt', p.ordinaryDividendsCents),
    amtTagIfPositive('QualifiedDividendsAmt', p.qualifiedDividendsCents),
    amtTagIfPositive('TotalCapitalDistributionsAmt', p.totalCapitalGainCents),
    amtTagIfPositive('FederalIncomeTaxWithheldAmt', p.federalTaxWithheldCents),
    renderStateLocalTaxGrp(ctx.form),
  ].join(''));
}
