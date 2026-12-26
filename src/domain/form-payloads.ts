/**
 * Typed IRS/SSA information-return box payloads in integer cents.
 */

/** Form 1099-NEC Nonemployee Compensation boxes in integer cents. */
export interface Form1099NecPayload {
  readonly formType: '1099-NEC';
  readonly nonemployeeCompCents: number;
  readonly federalTaxWithheldCents: number;
  readonly stateCode?: string;
  readonly stateTaxWithheldCents?: number;
  readonly stateIncomeCents?: number;
  readonly paymentCategory?: 'general' | 'attorneys_fees';
}

/** Form 1099-MISC Miscellaneous Information boxes in integer cents. */
export interface Form1099MiscPayload {
  readonly formType: '1099-MISC';
  readonly rentsCents: number;
  readonly royaltiesCents: number;
  readonly otherIncomeCents: number;
  readonly medicalHealthCents: number;
  readonly grossAttorneyCents: number;
  readonly federalTaxWithheldCents: number;
  readonly stateCode?: string;
  readonly stateTaxWithheldCents?: number;
}

/** Form 1099-INT Interest Income boxes in integer cents. */
export interface Form1099IntPayload {
  readonly formType: '1099-INT';
  readonly interestIncomeCents: number;
  readonly earlyWithdrawalPenaltyCents: number;
  readonly federalTaxWithheldCents: number;
  readonly taxExemptInterestCents: number;
  readonly stateCode?: string;
  readonly stateTaxWithheldCents?: number;
}

/** Form 1099-DIV Dividends and Distributions boxes in integer cents. */
export interface Form1099DivPayload {
  readonly formType: '1099-DIV';
  readonly ordinaryDividendsCents: number;
  readonly qualifiedDividendsCents: number;
  readonly totalCapitalGainCents: number;
  readonly federalTaxWithheldCents: number;
  readonly stateCode?: string;
  readonly stateTaxWithheldCents?: number;
}

/** Form 1099-R Retirement and Pension Distributions boxes in integer cents. */
export interface Form1099RPayload {
  readonly formType: '1099-R';
  readonly grossDistributionCents: number;
  readonly taxableAmountCents: number;
  readonly federalTaxWithheldCents: number;
  readonly distributionCode: string;
  readonly iraSepSimple: boolean;
  readonly stateCode?: string;
  readonly stateTaxWithheldCents?: number;
}

/** Form 1099-K Payment Card and Third Party Network Transactions payload. */
export interface Form1099KPayload {
  readonly formType: '1099-K';
  readonly grossAmountCents: number;
  readonly cardNotPresentCents: number;
  readonly transactionCount: number;
  readonly federalTaxWithheldCents: number;
  readonly merchantCategoryCode?: string;
  readonly stateCode?: string;
  readonly stateTaxWithheldCents?: number;
}

/** Form 1098 Mortgage Interest Statement boxes in integer cents. */
export interface Form1098Payload {
  readonly formType: '1098';
  readonly mortgageInterestCents: number;
  readonly outstandingPrincipalCents: number;
  readonly mortgageInsuranceCents: number;
  readonly pointsPaidCents: number;
  readonly propertyTaxCents: number;
}

/** Single Form W-2 Box 12 letter code and integer-cent amount. */
export interface W2Box12Item {
  readonly code: string;
  readonly amountCents: number;
}

/** Form W-2 Wage and Tax Statement payload (Boxes 1-20) in integer cents. */
export interface FormW2Payload {
  readonly formType: 'W-2';
  readonly wagesTipsOtherCents: number;
  readonly federalIncomeTaxWithheldCents: number;
  readonly socialSecurityWagesCents: number;
  readonly socialSecurityTaxWithheldCents: number;
  readonly medicareWagesCents: number;
  readonly medicareTaxWithheldCents: number;
  readonly socialSecurityTipsCents: number;
  readonly allocatedTipsCents: number;
  readonly dependentCareBenefitsCents: number;
  readonly nonqualifiedPlansCents: number;
  readonly box12: readonly W2Box12Item[];
  readonly statutoryEmployee: boolean;
  readonly retirementPlan: boolean;
  readonly thirdPartySickPay: boolean;
  readonly stateCode?: string;
  readonly stateEmployerId?: string;
  readonly stateWagesCents?: number;
  readonly stateIncomeTaxCents?: number;
  readonly localWagesCents?: number;
  readonly localIncomeTaxCents?: number;
  readonly localityName?: string;
}

/** Discriminated union of all supported information return box payloads. */
export type FormPayload =
  | Form1099NecPayload
  | Form1099MiscPayload
  | Form1099IntPayload
  | Form1099DivPayload
  | Form1099RPayload
  | Form1099KPayload
  | Form1098Payload
  | FormW2Payload;
