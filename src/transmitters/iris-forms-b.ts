/**
 * IRIS Form1099RDetail, Form1099KDetail, and Form1098Detail bodies.
 */
import { fail, formatCentsDecimal } from '../core/index.ts';
import type { Form1098Payload, Form1099KPayload, Form1099RPayload } from '../domain/index.ts';
import { xmlInd, xmlTag } from './iris-escape.ts';
import { amtTagIfPositive } from './iris-money.ts';
import { renderRecordLead, type IrisRecordContext } from './iris-record.ts';
import { renderStateLocalTaxGrp } from './iris-state.ts';

function wrap(tag: string, inner: string): string {
  return `<${tag}>${inner}</${tag}>`;
}

/** Render Form1099RDetail. */
export function renderRDetail(ctx: IrisRecordContext, p: Form1099RPayload): string {
  return wrap('Form1099RDetail', [
    renderRecordLead(ctx),
    amtTagIfPositive('GrossDistributionAmt', p.grossDistributionCents),
    amtTagIfPositive('TaxableAmt', p.taxableAmountCents),
    xmlInd('TxblAmountNotDeterminedInd', false),
    xmlInd('TotalDistributionInd', false),
    amtTagIfPositive('FederalIncomeTaxWithheldAmt', p.federalTaxWithheldCents),
    xmlTag('Form1099RDistributionCd', p.distributionCode.toUpperCase()),
    xmlInd('IRASEPSIMPLEInd', p.iraSepSimple),
    xmlInd('TrumpAccountInd', false),
    xmlInd('FATCAFilingRequirementInd', false),
    renderStateLocalTaxGrp(ctx.form),
  ].join(''));
}

/** Render Form1099KDetail. CPA REVIEW ITEM: PSE/EPF/card indicators default to payment-card PSE. */
export function renderKDetail(ctx: IrisRecordContext, p: Form1099KPayload): string {
  if (!Number.isFinite(p.transactionCount) || !Number.isSafeInteger(p.transactionCount) || p.transactionCount < 0) {
    fail('INVALID_INPUT', 'PaymentTransactionCnt must be a non-negative safe integer');
  }
  const mcc = p.merchantCategoryCode !== undefined ? xmlTag('MerchantCategoryCd', p.merchantCategoryCode) : '';
  return wrap('Form1099KDetail', [
    renderRecordLead(ctx),
    xmlInd('PSEInd', true),
    xmlInd('EPFOrOtherThirdPartyInd', false),
    xmlInd('PaymentCardInd', true),
    xmlInd('ThirdPartyNetworkInd', false),
    xmlInd('SecondTINNoticeInd', false),
    amtTagIfPositive('GrossAmt', p.grossAmountCents),
    amtTagIfPositive('CardNotPresentTransAmt', p.cardNotPresentCents),
    mcc,
    xmlTag('PaymentTransactionCnt', String(p.transactionCount)),
    amtTagIfPositive('FederalIncomeTaxWithheldAmt', p.federalTaxWithheldCents),
    renderStateLocalTaxGrp(ctx.form),
  ].join(''));
}

/**
 * Render Form1098Detail.
 * Property tax has no dedicated TY2026 IRIS element; non-zero amounts go to OtherTxt.
 * CPA REVIEW ITEM.
 */
export function render1098Detail(ctx: IrisRecordContext, p: Form1098Payload): string {
  const other = p.propertyTaxCents > 0 ? xmlTag('OtherTxt', `Property tax ${formatCentsDecimal(p.propertyTaxCents)}`) : '';
  return wrap('Form1098Detail', [
    renderRecordLead(ctx),
    amtTagIfPositive('MortgageInterestReceivedAmt', p.mortgageInterestCents),
    amtTagIfPositive('OutstandingMortgPrincipalAmt', p.outstandingPrincipalCents),
    amtTagIfPositive('MortgageInsurancePremiumsAmt', p.mortgageInsuranceCents),
    amtTagIfPositive('PrinResPurchasePointsPaidAmt', p.pointsPaidCents),
    xmlInd('PropAddrSameBorrowerAddrInd', true),
    other,
  ].join(''));
}
