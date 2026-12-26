/**
 * Domain data contracts for sovereign-eforms: payers, recipients, W-9/TIN governance,
 * Tax Year 2025/2026 1099/1098/W-2/W-3 returns, preflight reports, and hash-chained audit logs.
 */
import type { TaxYear } from '../core/index.ts';

/** IRS/SSA taxpayer identification number category. */
export type TinType = 'EIN' | 'SSN' | 'ITIN';

/** Recipient W-9 certification state governing IRC §3406 backup withholding. */
export type W9Status = 'verified' | 'pending' | 'missing' | 'tin_mismatch';

/** Information return filing lifecycle state. */
export type FilingStatus = 'original' | 'corrected' | 'void';

/** Supported IRS/SSA information return form types. */
export type FormType = '1099-NEC' | '1099-MISC' | '1099-INT' | '1099-DIV' | '1099-R' | '1099-K' | '1098' | 'W-2';

/** US or foreign mailing address for payers, recipients, and employees. */
export interface PostalAddress {
  readonly street: string;
  readonly city: string;
  readonly state: string;
  readonly zip: string;
  readonly country?: string;
  readonly foreign?: boolean;
}

/** Filing entity (business or employer) issuing information returns. */
export interface PayerRecord {
  readonly id: string;
  readonly legalName: string;
  readonly tin: string;
  readonly tinType: 'EIN';
  readonly address: PostalAddress;
  readonly phone?: string;
  readonly irisTcc?: string;
  readonly bsoUserId?: string;
  readonly stateEmployerId?: string;
  readonly cfsfEnabled: boolean;
}

/** Payee, contractor, borrower, or employee receiving an information return. */
export interface RecipientRecord {
  readonly id: string;
  readonly legalName: string;
  readonly tin: string;
  readonly tinType: TinType;
  readonly address: PostalAddress;
  readonly w9Status: W9Status;
  readonly backupWithholdingRequired: boolean;
  readonly accountNumber?: string;
  readonly entityType?: 'individual' | 'partnership' | 'llc-partnership' | 'c-corp' | 's-corp';
}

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
export type FormPayload = Form1099NecPayload | Form1099MiscPayload | Form1099IntPayload | Form1099DivPayload | Form1099RPayload | Form1099KPayload | Form1098Payload | FormW2Payload;

/** Persisted filing record binding payer, recipient, tax year, and lifecycle state. */
export interface FilingRecord {
  readonly id: string;
  readonly taxYear: TaxYear;
  readonly payerId: string;
  readonly recipientId: string;
  readonly status: FilingStatus;
  readonly isCorrection: boolean;
  readonly supersedesFormId?: string;
  readonly createdAt: string;
  readonly payload: FormPayload;
}

/** Aggregated Form W-3 Transmittal totals across active W-2 forms for one employer. */
export interface W3Summary {
  readonly taxYear: TaxYear;
  readonly payerId: string;
  readonly w2Count: number;
  readonly wagesTipsOtherCents: number;
  readonly federalIncomeTaxWithheldCents: number;
  readonly socialSecurityWagesCents: number;
  readonly socialSecurityTaxWithheldCents: number;
  readonly medicareWagesCents: number;
  readonly medicareTaxWithheldCents: number;
  readonly stateWagesCents: number;
  readonly stateIncomeTaxCents: number;
}

/** Single SHA-256 hash-chained audit event with masked TIN guarantees. */
export interface AuditEntry {
  readonly seq: number;
  readonly timestamp: string;
  readonly action: string;
  readonly entityId: string;
  readonly summary: string;
  readonly prevHash: string;
  readonly hash: string;
}

/** Store-level filing settings including optional 1099-NEC threshold override. */
export interface EformsSettings {
  readonly taxYear: TaxYear;
  readonly necThresholdOverrideCents?: number;
}

/** Root persisted JSON store for sovereign-eforms. */
export interface EformsStore {
  readonly schemaVersion: 1;
  readonly settings: EformsSettings;
  readonly payers: PayerRecord[];
  readonly recipients: RecipientRecord[];
  readonly forms: FilingRecord[];
  readonly auditLog: AuditEntry[];
}

/** Individual blocker or advisory warning surfaced by pre-filing governance. */
export interface PreflightIssue {
  readonly severity: 'blocker' | 'warning';
  readonly code: string;
  readonly entityId: string;
  readonly message: string;
}

/** Aggregated fail-closed preflight result for IRS IRIS or SSA EFW2 transmission. */
export interface PreflightReport {
  readonly ok: boolean;
  readonly taxYear: TaxYear;
  readonly channel: 'iris' | 'efw2' | 'all';
  readonly formCount: number;
  readonly blockers: readonly PreflightIssue[];
  readonly warnings: readonly PreflightIssue[];
}
