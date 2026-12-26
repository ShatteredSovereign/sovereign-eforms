/**
 * Direct JSON bridge adapters for sovereign-accounting AP vendors and sovereign-payroll W-2 summaries.
 */
import type { TaxYear } from '../core/index.ts';
import {
  recordForm,
  upsertRecipient,
  type EformsStore,
  type PostalAddress,
  type TinType,
  type W9Status,
} from '../domain/index.ts';

/** Vendor payment summary exported by sovereign-accounting AP ledger. */
export interface AccountingApVendorRecord {
  readonly vendorId: string;
  readonly legalName: string;
  readonly tin: string;
  readonly tinType: TinType;
  readonly address: PostalAddress;
  readonly w9Status: W9Status;
  readonly nonemployeeCompCents: number;
  readonly federalTaxWithheldCents: number;
  readonly stateCode?: string;
  readonly stateTaxWithheldCents?: number;
  readonly entityType?: 'individual' | 'partnership' | 'llc-partnership' | 'c-corp' | 's-corp';
  readonly paymentCategory?: 'general' | 'attorneys_fees';
  readonly clientId?: string;
}

/** Employee annual W-2 summary exported by sovereign-payroll. */
export interface PayrollW2BridgeRecord {
  readonly employeeId: string;
  readonly legalName: string;
  readonly ssn: string;
  readonly address: PostalAddress;
  readonly wagesTipsOtherCents: number;
  readonly federalIncomeTaxWithheldCents: number;
  readonly socialSecurityWagesCents: number;
  readonly socialSecurityTaxWithheldCents: number;
  readonly medicareWagesCents: number;
  readonly medicareTaxWithheldCents: number;
  readonly stateCode?: string;
  readonly stateWagesCents?: number;
  readonly stateIncomeTaxCents?: number;
  readonly clientId?: string;
}

function importOneVendor(store: EformsStore, payerId: string, taxYear: TaxYear, v: AccountingApVendorRecord): void {
  upsertRecipient(store, {
    id: v.vendorId,
    legalName: v.legalName,
    tin: v.tin,
    tinType: v.tinType,
    address: v.address,
    w9Status: v.w9Status,
    ...(v.entityType !== undefined ? { entityType: v.entityType } : {}),
    ...(v.clientId !== undefined ? { clientId: v.clientId } : {}),
  });
  recordForm(store, {
    id: `nec-${taxYear}-${v.vendorId}`,
    taxYear,
    payerId,
    recipientId: v.vendorId,
    ...(v.clientId !== undefined ? { clientId: v.clientId } : {}),
    payload: {
      formType: '1099-NEC',
      nonemployeeCompCents: v.nonemployeeCompCents,
      federalTaxWithheldCents: v.federalTaxWithheldCents,
      ...(v.stateCode !== undefined ? { stateCode: v.stateCode } : {}),
      ...(v.stateTaxWithheldCents !== undefined ? { stateTaxWithheldCents: v.stateTaxWithheldCents } : {}),
      ...(v.paymentCategory !== undefined ? { paymentCategory: v.paymentCategory } : {}),
    },
  });
}

/** Import AP vendor payments from sovereign-accounting into 1099-NEC records. */
export function importAccountingApVendors(
  store: EformsStore,
  payerId: string,
  taxYear: TaxYear,
  vendors: readonly AccountingApVendorRecord[],
): number {
  let imported = 0;
  for (const v of vendors) {
    importOneVendor(store, payerId, taxYear, v);
    imported++;
  }
  return imported;
}

function buildW2FromBridge(e: PayrollW2BridgeRecord) {
  return {
    formType: 'W-2' as const,
    wagesTipsOtherCents: e.wagesTipsOtherCents,
    federalIncomeTaxWithheldCents: e.federalIncomeTaxWithheldCents,
    socialSecurityWagesCents: e.socialSecurityWagesCents,
    socialSecurityTaxWithheldCents: e.socialSecurityTaxWithheldCents,
    medicareWagesCents: e.medicareWagesCents,
    medicareTaxWithheldCents: e.medicareTaxWithheldCents,
    socialSecurityTipsCents: 0,
    allocatedTipsCents: 0,
    dependentCareBenefitsCents: 0,
    nonqualifiedPlansCents: 0,
    box12: [],
    statutoryEmployee: false,
    retirementPlan: false,
    thirdPartySickPay: false,
    ...(e.stateCode !== undefined ? { stateCode: e.stateCode } : {}),
    ...(e.stateWagesCents !== undefined ? { stateWagesCents: e.stateWagesCents } : {}),
    ...(e.stateIncomeTaxCents !== undefined ? { stateIncomeTaxCents: e.stateIncomeTaxCents } : {}),
  };
}

/** Import annual W-2 employee summaries from sovereign-payroll into W-2 records. */
export function importPayrollW2Summaries(
  store: EformsStore,
  payerId: string,
  taxYear: TaxYear,
  employees: readonly PayrollW2BridgeRecord[],
): number {
  let imported = 0;
  for (const e of employees) {
    upsertRecipient(store, {
      id: e.employeeId,
      legalName: e.legalName,
      tin: e.ssn,
      tinType: 'SSN',
      address: e.address,
      w9Status: 'verified',
      ...(e.clientId !== undefined ? { clientId: e.clientId } : {}),
    });
    recordForm(store, {
      id: `w2-${taxYear}-${e.employeeId}`,
      taxYear,
      payerId,
      recipientId: e.employeeId,
      ...(e.clientId !== undefined ? { clientId: e.clientId } : {}),
      payload: buildW2FromBridge(e),
    });
    imported++;
  }
  return imported;
}
