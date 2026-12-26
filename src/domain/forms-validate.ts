/**
 * Deterministic validation for 1099-NEC/MISC/INT/DIV/R/K, 1098, and W-2 payloads.
 */
import { assertNonNegativeCents, assertPositiveInt, assertStateCode, fail } from '../core/index.ts';
import type {
  Form1098Payload,
  Form1099DivPayload,
  Form1099IntPayload,
  Form1099KPayload,
  Form1099MiscPayload,
  Form1099NecPayload,
  Form1099RPayload,
  FormPayload,
  FormW2Payload,
} from './types.ts';

const VALID_1099R_CODES: ReadonlySet<string> = new Set([
  '1', '2', '3', '4', '5', '6', '7', '8', '9', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'J', 'K', 'L', 'M', 'N', 'P', 'Q', 'R', 'S', 'T', 'U', 'W',
]);
const VALID_BOX12_CODES: ReadonlySet<string> = new Set([
  'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'J', 'K', 'L', 'M', 'N', 'P', 'Q', 'R', 'S', 'T', 'V', 'W', 'Y', 'Z', 'AA', 'BB', 'DD', 'EE', 'FF', 'GG', 'HH', 'II',
]);

function validateOptionalState(stateCode: string | undefined, stateTaxCents: number | undefined): void {
  if (stateCode !== undefined) assertStateCode(stateCode, 'stateCode');
  if (stateTaxCents !== undefined) assertNonNegativeCents(stateTaxCents, 'stateTaxWithheldCents');
}

function validate1099Nec(p: Form1099NecPayload): void {
  assertNonNegativeCents(p.nonemployeeCompCents, 'nonemployeeCompCents');
  assertNonNegativeCents(p.federalTaxWithheldCents, 'federalTaxWithheldCents');
  validateOptionalState(p.stateCode, p.stateTaxWithheldCents);
  if (p.stateIncomeCents !== undefined) assertNonNegativeCents(p.stateIncomeCents, 'stateIncomeCents');
  if (p.paymentCategory !== undefined) assertPaymentCategory(p.paymentCategory);
}

function validate1099Misc(p: Form1099MiscPayload): void {
  assertNonNegativeCents(p.rentsCents, 'rentsCents');
  assertNonNegativeCents(p.royaltiesCents, 'royaltiesCents');
  assertNonNegativeCents(p.otherIncomeCents, 'otherIncomeCents');
  assertNonNegativeCents(p.medicalHealthCents, 'medicalHealthCents');
  assertNonNegativeCents(p.grossAttorneyCents, 'grossAttorneyCents');
  assertNonNegativeCents(p.federalTaxWithheldCents, 'federalTaxWithheldCents');
  validateOptionalState(p.stateCode, p.stateTaxWithheldCents);
}

function validate1099Int(p: Form1099IntPayload): void {
  assertNonNegativeCents(p.interestIncomeCents, 'interestIncomeCents');
  assertNonNegativeCents(p.earlyWithdrawalPenaltyCents, 'earlyWithdrawalPenaltyCents');
  assertNonNegativeCents(p.federalTaxWithheldCents, 'federalTaxWithheldCents');
  assertNonNegativeCents(p.taxExemptInterestCents, 'taxExemptInterestCents');
  validateOptionalState(p.stateCode, p.stateTaxWithheldCents);
}

function validate1099Div(p: Form1099DivPayload): void {
  assertNonNegativeCents(p.ordinaryDividendsCents, 'ordinaryDividendsCents');
  assertNonNegativeCents(p.qualifiedDividendsCents, 'qualifiedDividendsCents');
  assertNonNegativeCents(p.totalCapitalGainCents, 'totalCapitalGainCents');
  assertNonNegativeCents(p.federalTaxWithheldCents, 'federalTaxWithheldCents');
  if (p.qualifiedDividendsCents > p.ordinaryDividendsCents) {
    fail('INVALID_INPUT', 'Qualified dividends cannot exceed ordinary dividends');
  }
  validateOptionalState(p.stateCode, p.stateTaxWithheldCents);
}

function validate1099R(p: Form1099RPayload): void {
  assertNonNegativeCents(p.grossDistributionCents, 'grossDistributionCents');
  assertNonNegativeCents(p.taxableAmountCents, 'taxableAmountCents');
  assertNonNegativeCents(p.federalTaxWithheldCents, 'federalTaxWithheldCents');
  if (!VALID_1099R_CODES.has(p.distributionCode.toUpperCase())) {
    fail('INVALID_INPUT', `Invalid 1099-R distribution code: ${p.distributionCode}`);
  }
  validateOptionalState(p.stateCode, p.stateTaxWithheldCents);
}

function validate1099K(p: Form1099KPayload): void {
  assertNonNegativeCents(p.grossAmountCents, 'grossAmountCents');
  assertNonNegativeCents(p.cardNotPresentCents, 'cardNotPresentCents');
  assertPositiveInt(p.transactionCount, 'transactionCount');
  assertNonNegativeCents(p.federalTaxWithheldCents, 'federalTaxWithheldCents');
  validateOptionalState(p.stateCode, p.stateTaxWithheldCents);
}

function validate1098(p: Form1098Payload): void {
  assertNonNegativeCents(p.mortgageInterestCents, 'mortgageInterestCents');
  assertNonNegativeCents(p.outstandingPrincipalCents, 'outstandingPrincipalCents');
  assertNonNegativeCents(p.mortgageInsuranceCents, 'mortgageInsuranceCents');
  assertNonNegativeCents(p.pointsPaidCents, 'pointsPaidCents');
  assertNonNegativeCents(p.propertyTaxCents, 'propertyTaxCents');
}

function validateW2(p: FormW2Payload): void {
  assertNonNegativeCents(p.wagesTipsOtherCents, 'wagesTipsOtherCents');
  assertNonNegativeCents(p.federalIncomeTaxWithheldCents, 'federalIncomeTaxWithheldCents');
  assertNonNegativeCents(p.socialSecurityWagesCents, 'socialSecurityWagesCents');
  assertNonNegativeCents(p.socialSecurityTaxWithheldCents, 'socialSecurityTaxWithheldCents');
  assertNonNegativeCents(p.medicareWagesCents, 'medicareWagesCents');
  assertNonNegativeCents(p.medicareTaxWithheldCents, 'medicareTaxWithheldCents');
  for (const item of p.box12) {
    if (!VALID_BOX12_CODES.has(item.code.toUpperCase())) {
      fail('INVALID_INPUT', `Invalid W-2 Box 12 code: ${item.code}`);
    }
    assertNonNegativeCents(item.amountCents, `box12[${item.code}]`);
  }
  validateOptionalState(p.stateCode, p.stateIncomeTaxCents);
  if (p.stateWagesCents !== undefined) assertNonNegativeCents(p.stateWagesCents, 'stateWagesCents');
}

const VALIDATORS: ReadonlyMap<FormPayload['formType'], (p: FormPayload) => void> = new Map([
  ['1099-NEC', (p) => { validate1099Nec(p as Form1099NecPayload); }],
  ['1099-MISC', (p) => { validate1099Misc(p as Form1099MiscPayload); }],
  ['1099-INT', (p) => { validate1099Int(p as Form1099IntPayload); }],
  ['1099-DIV', (p) => { validate1099Div(p as Form1099DivPayload); }],
  ['1099-R', (p) => { validate1099R(p as Form1099RPayload); }],
  ['1099-K', (p) => { validate1099K(p as Form1099KPayload); }],
  ['1098', (p) => { validate1098(p as Form1098Payload); }],
  ['W-2', (p) => { validateW2(p as FormW2Payload); }],
]);

const SUPPORTED_FORM_TYPES: ReadonlySet<string> = new Set([
  '1099-NEC', '1099-MISC', '1099-INT', '1099-DIV', '1099-R', '1099-K', '1098', 'W-2',
]);

const PAYMENT_CATEGORIES: ReadonlySet<string> = new Set(['general', 'attorneys_fees']);

/** Validate a supported IRS information-return form type. */
export function assertFormType(raw: string): FormPayload['formType'] {
  const cleaned = raw.trim().toUpperCase();
  const normalized = cleaned === 'W2' ? 'W-2' : cleaned;
  if (!SUPPORTED_FORM_TYPES.has(normalized)) {
    fail('UNSUPPORTED_FORM_TYPE', `Unsupported formType: ${raw}. Supported: 1099-NEC, 1099-MISC, 1099-INT, 1099-DIV, 1099-R, 1099-K, 1098, W-2`);
  }
  return normalized as FormPayload['formType'];
}

/** Validate an optional 1099-NEC payment category. */
export function assertPaymentCategory(raw: string | undefined): 'general' | 'attorneys_fees' | undefined {
  if (raw === undefined || raw.trim().length === 0) return undefined;
  const cleaned = raw.trim().toLowerCase().replaceAll('-', '_');
  if (!PAYMENT_CATEGORIES.has(cleaned)) {
    fail('INVALID_INPUT', `Unsupported paymentCategory: ${raw} (supported: general, attorneys_fees)`);
  }
  return cleaned as 'general' | 'attorneys_fees';
}

/** Validate any supported information return payload. */
export function validateFormPayload(payload: FormPayload): void {
  assertFormType(payload.formType);
  const validator = VALIDATORS.get(payload.formType);
  if (validator === undefined) {
    fail('UNSUPPORTED_FORM_TYPE', `Unsupported formType: ${String((payload as { formType: unknown }).formType)}. Supported: 1099-NEC, 1099-MISC, 1099-INT, 1099-DIV, 1099-R, 1099-K, 1098, W-2`);
  }
  validator(payload);
}
