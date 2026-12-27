/**
 * Domain data contracts for sovereign-eforms: payers, recipients, W-9/TIN governance,
 * Tax Year 2025/2026 1099/1098/W-2/W-3 returns, preflight reports, and hash-chained audit logs.
 */
import type { TaxYear } from '../core/index.ts';
import type { FormPayload } from './form-payloads.ts';

export type {
  Form1098Payload,
  Form1099DivPayload,
  Form1099IntPayload,
  Form1099KPayload,
  Form1099MiscPayload,
  Form1099NecPayload,
  Form1099RPayload,
  FormPayload,
  FormW2Payload,
  W2Box12Item,
} from './form-payloads.ts';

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
  readonly dbaName?: string;
  readonly email?: string;
  readonly irisTcc?: string;
  readonly bsoUserId?: string;
  readonly stateEmployerId?: string;
  readonly cfsfEnabled: boolean;
  readonly clientId?: string;
  readonly engagementId?: string;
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
  readonly clientId?: string;
}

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
  readonly clientId?: string;
  readonly engagementId?: string;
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

/** Provenance record for a year-over-year client file rollover. */
export interface ClientYearRolloverRecord {
  readonly fromYear: TaxYear;
  readonly toYear: TaxYear;
  readonly clientId?: string;
  readonly carriedPayerIds: readonly string[];
  readonly carriedRecipientIds: readonly string[];
  readonly rolledOverAt: string;
  readonly hash: string;
}

/** Attachment reference recorded on a client's store history after binder export. */
export interface ClientAttachmentRef {
  readonly clientId: string;
  readonly taxYear?: TaxYear;
  readonly kind: string;
  readonly relativePath: string;
  readonly sha256: string;
  readonly createdAt: string;
}

/** Root persisted JSON store for sovereign-eforms. */
export interface EformsStore {
  schemaVersion: 1 | 2;
  settings: EformsSettings;
  readonly payers: PayerRecord[];
  readonly recipients: RecipientRecord[];
  readonly forms: FilingRecord[];
  readonly auditLog: AuditEntry[];
  rollovers: ClientYearRolloverRecord[];
  attachments: ClientAttachmentRef[];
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
