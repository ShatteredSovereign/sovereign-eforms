/**
 * TY2025/TY2026 1099-NEC and 1099-MISC reportability (Suite 5 / Spec C).
 * CPA REVIEW ITEM: thresholds, Box 10 $600 floor, and C/S-corp exceptions.
 */
import { fail, type TaxYear } from '../core/index.ts';
import { getTaxYearRules, resolveNecThresholdCents } from './tax-year-rules.ts';
import type { FilingRecord, Form1099MiscPayload, Form1099NecPayload, RecipientRecord } from './types.ts';

/** Payee federal tax classification used for 1099 corporate-exemption rules. CPA REVIEW ITEM. */
export type PayeeEntityType = NonNullable<RecipientRecord['entityType']>;

/** 1099-NEC payment category. Attorney fees remain reportable to C/S corporations. */
export type NecPaymentCategory = NonNullable<Form1099NecPayload['paymentCategory']>;

/** Result of a 1099 reportability determination. */
export interface ReportabilityResult {
  readonly reportable: boolean;
  readonly reason: string;
  readonly formType: '1099-NEC' | '1099-MISC';
  readonly cpaReviewItem: 'CPA REVIEW ITEM';
}

function assertCents(value: number, label: string): number {
  if (!Number.isFinite(value) || !Number.isSafeInteger(value) || value < 0) {
    fail('INVALID_INPUT', `${label} must be a non-negative safe integer cent amount`);
  }
  return value;
}

function isCorporation(entityType: PayeeEntityType | undefined): boolean {
  return entityType === 'c-corp' || entityType === 's-corp';
}

function meetsThreshold(amountCents: number, thresholdCents: number, withheldCents: number): boolean {
  if (assertCents(withheldCents, 'federalTaxWithheldCents') > 0) return true;
  return assertCents(amountCents, 'amountCents') >= thresholdCents;
}

function result(formType: '1099-NEC' | '1099-MISC', reportable: boolean, reason: string): ReportabilityResult {
  return { reportable, reason, formType, cpaReviewItem: 'CPA REVIEW ITEM' };
}

/** Determine 1099-NEC reportability, including C/S-corp attorney-fee exceptions. */
export function evaluateNecReportability(input: {
  readonly taxYear: TaxYear;
  readonly amountCents: number;
  readonly federalTaxWithheldCents: number;
  readonly entityType?: PayeeEntityType;
  readonly paymentCategory?: NecPaymentCategory;
  readonly necThresholdOverrideCents?: number;
}): ReportabilityResult {
  const category = input.paymentCategory ?? 'general';
  if (isCorporation(input.entityType) && category !== 'attorneys_fees' && input.federalTaxWithheldCents === 0) {
    return result('1099-NEC', false, 'CORP_EXEMPT');
  }
  const threshold = resolveNecThresholdCents(input.taxYear, input.necThresholdOverrideCents);
  const reportable = meetsThreshold(input.amountCents, threshold, input.federalTaxWithheldCents);
  return result('1099-NEC', reportable, reportable ? 'REPORTABLE' : 'BELOW_THRESHOLD');
}

function miscBoxReportable(amount: number, threshold: number, withheld: number, corpExempt: boolean): boolean {
  if (amount === 0) return false;
  if (corpExempt && withheld === 0) return false;
  return meetsThreshold(amount, threshold, withheld);
}

function miscGeneralReportable(payload: Form1099MiscPayload, taxYear: TaxYear, corp: boolean): boolean {
  const rules = getTaxYearRules(taxYear);
  const withheld = payload.federalTaxWithheldCents;
  return miscBoxReportable(payload.rentsCents, rules.miscGeneralThresholdCents, withheld, corp)
    || miscBoxReportable(payload.otherIncomeCents, rules.miscGeneralThresholdCents, withheld, corp)
    || miscBoxReportable(payload.royaltiesCents, rules.miscRoyaltyThresholdCents, withheld, corp);
}

function miscExceptionReportable(payload: Form1099MiscPayload, taxYear: TaxYear): boolean {
  const rules = getTaxYearRules(taxYear);
  const withheld = payload.federalTaxWithheldCents;
  return miscBoxReportable(payload.medicalHealthCents, rules.miscMedicalThresholdCents, withheld, false)
    || miscBoxReportable(payload.grossAttorneyCents, rules.miscAttorneyGrossProceedsThresholdCents, withheld, false);
}

/** Determine 1099-MISC reportability. Box 10 attorney proceeds stay $600 in TY2026. */
export function evaluateMiscReportability(input: {
  readonly taxYear: TaxYear;
  readonly payload: Form1099MiscPayload;
  readonly entityType?: PayeeEntityType;
}): ReportabilityResult {
  const corp = isCorporation(input.entityType);
  const withheld = input.payload.federalTaxWithheldCents;
  const reportable = miscGeneralReportable(input.payload, input.taxYear, corp)
    || miscExceptionReportable(input.payload, input.taxYear)
    || withheld > 0;
  if (!reportable && corp) return result('1099-MISC', false, 'CORP_EXEMPT');
  return result('1099-MISC', reportable, reportable ? 'REPORTABLE' : 'BELOW_THRESHOLD');
}

function necFromForm(form: FilingRecord, payload: Form1099NecPayload, recipient: RecipientRecord | undefined, override?: number): ReportabilityResult {
  return evaluateNecReportability({
    taxYear: form.taxYear,
    amountCents: payload.nonemployeeCompCents,
    federalTaxWithheldCents: payload.federalTaxWithheldCents,
    ...(recipient?.entityType !== undefined ? { entityType: recipient.entityType } : {}),
    ...(payload.paymentCategory !== undefined ? { paymentCategory: payload.paymentCategory } : {}),
    ...(override !== undefined ? { necThresholdOverrideCents: override } : {}),
  });
}

/** Evaluate reportability for a stored 1099-NEC or 1099-MISC filing record. */
export function evaluateFormReportability(
  form: FilingRecord,
  recipient: RecipientRecord | undefined,
  necThresholdOverrideCents?: number,
): ReportabilityResult | undefined {
  if (form.payload.formType === '1099-NEC') return necFromForm(form, form.payload, recipient, necThresholdOverrideCents);
  if (form.payload.formType !== '1099-MISC') return undefined;
  return evaluateMiscReportability({
    taxYear: form.taxYear,
    payload: form.payload,
    ...(recipient?.entityType !== undefined ? { entityType: recipient.entityType } : {}),
  });
}
