/**
 * Fail-closed pre-filing gate for IRS IRIS XML and SSA EFW2 transmissions.
 */
import { fail, type TaxYear } from '../core/index.ts';
import { getActiveForms } from './forms.ts';
import { evaluateFormReportability } from './reportability.ts';
import { getTaxYearRules } from './tax-year-rules.ts';
import { requiresBackupWithholding, validateTin } from './tin.ts';
import type {
  EformsStore,
  FilingRecord,
  FormW2Payload,
  PayerRecord,
  PreflightIssue,
  PreflightReport,
  RecipientRecord,
} from './types.ts';

const IRIS_TCC_PATTERN = /^[A-Z0-9]{5}$/;
const BPS_SCALE = 10_000;
const HALF_BPS = 5_000;
const TAX_TOLERANCE_CENTS = 200;

function checkPayer(payer: PayerRecord, channel: 'iris' | 'efw2' | 'all', blockers: PreflightIssue[]): void {
  const ein = validateTin(payer.tin, 'EIN');
  if (!ein.valid) {
    blockers.push({ severity: 'blocker', code: 'PAYER_EIN_INVALID', entityId: payer.id, message: `Invalid payer EIN: ${ein.reason ?? 'invalid'}` });
  }
  if (payer.legalName.trim().length === 0) {
    blockers.push({ severity: 'blocker', code: 'PAYER_NAME_MISSING', entityId: payer.id, message: 'Payer legal name is required' });
  }
  if (channel !== 'efw2') {
    const tcc = (payer.irisTcc ?? '').trim().toUpperCase();
    if (!IRIS_TCC_PATTERN.test(tcc)) {
      blockers.push({ severity: 'blocker', code: 'PAYER_TCC_INVALID', entityId: payer.id, message: 'Valid 5-character IRS IRIS TCC is required for 1099/1098 transmission' });
    }
  }
}

function checkRecipient(
  rec: RecipientRecord,
  blockers: PreflightIssue[],
  warnings: PreflightIssue[],
): void {
  const tin = validateTin(rec.tin, rec.tinType);
  if (!tin.valid) {
    blockers.push({ severity: 'blocker', code: 'RECIPIENT_TIN_INVALID', entityId: rec.id, message: `Invalid recipient ${rec.tinType} (${tin.masked}): ${tin.reason ?? 'invalid'}` });
  }
  if (rec.legalName.trim().length === 0) {
    blockers.push({ severity: 'blocker', code: 'RECIPIENT_NAME_MISSING', entityId: rec.id, message: 'Recipient legal name is required' });
  }
  if (requiresBackupWithholding(rec.w9Status, tin.valid)) {
    warnings.push({
      severity: 'warning',
      code: 'BACKUP_WITHHOLDING_24PCT',
      entityId: rec.id,
      message: `W-9 status is "${rec.w9Status}": 24% IRC §3406 backup withholding applies`,
    });
  }
}

function checkW2Rules(form: FilingRecord, p: FormW2Payload, warnings: PreflightIssue[]): void {
  const rules = getTaxYearRules(form.taxYear);
  if (p.socialSecurityWagesCents > rules.socialSecurityWageBaseCents) {
    warnings.push({
      severity: 'warning',
      code: 'W2_SS_WAGE_BASE_EXCEEDED',
      entityId: form.id,
      message: `Social Security wages exceed ${form.taxYear} statutory cap (${rules.socialSecurityWageBaseCents} cents)`,
    });
  }
  const baseMed = Math.floor((p.medicareWagesCents * rules.medicareRateBps + HALF_BPS) / BPS_SCALE);
  const addlExcess = Math.max(0, p.medicareWagesCents - rules.additionalMedicareThresholdCents);
  const addlMed = Math.floor((addlExcess * rules.additionalMedicareRateBps + HALF_BPS) / BPS_SCALE);
  const expectedMed = baseMed + addlMed;
  if (Math.abs(p.medicareTaxWithheldCents - expectedMed) > TAX_TOLERANCE_CENTS) {
    warnings.push({
      severity: 'warning',
      code: 'W2_MEDICARE_MISMATCH',
      entityId: form.id,
      message: `Medicare tax (${p.medicareTaxWithheldCents}c) differs from statutory calculation (${expectedMed}c)`,
    });
  }
}

function reportabilityWarningCode(reason: string, formType: string): string {
  if (reason === 'CORP_EXEMPT') return 'CORP_1099_EXEMPT';
  return formType === '1099-NEC' ? 'BELOW_NEC_THRESHOLD' : 'BELOW_MISC_THRESHOLD';
}

function checkFormSpecifics(store: EformsStore, form: FilingRecord, warnings: PreflightIssue[]): void {
  if (form.payload.formType === 'W-2') {
    checkW2Rules(form, form.payload, warnings);
    return;
  }
  const recipient = store.recipients.find((r) => r.id === form.recipientId);
  const verdict = evaluateFormReportability(form, recipient, store.settings.necThresholdOverrideCents);
  if (verdict === undefined || verdict.reportable) return;
  const code = reportabilityWarningCode(verdict.reason, form.payload.formType);
  warnings.push({
    severity: 'warning',
    code,
    entityId: form.id,
    message: `${form.payload.formType} is not reportable for tax year ${form.taxYear} (${verdict.reason})`,
  });
}

function inspectFormPayer(
  store: EformsStore,
  payerId: string,
  channel: 'iris' | 'efw2' | 'all',
  blockers: PreflightIssue[],
): void {
  const payer = store.payers.find((p) => p.id === payerId);
  if (payer === undefined) {
    blockers.push({ severity: 'blocker', code: 'PAYER_MISSING', entityId: payerId, message: 'Referenced payer missing' });
    return;
  }
  checkPayer(payer, channel, blockers);
}

function inspectFormRecipient(
  store: EformsStore,
  recipientId: string,
  blockers: PreflightIssue[],
  warnings: PreflightIssue[],
): void {
  const rec = store.recipients.find((r) => r.id === recipientId);
  if (rec === undefined) {
    blockers.push({ severity: 'blocker', code: 'RECIPIENT_MISSING', entityId: recipientId, message: 'Referenced recipient missing' });
    return;
  }
  checkRecipient(rec, blockers, warnings);
}

/** Run fail-closed preflight validation across payers, recipients, and active forms. */
export function runPreflight(
  store: EformsStore,
  taxYear: TaxYear,
  channel: 'iris' | 'efw2' | 'all' = 'all',
): PreflightReport {
  const forms = getActiveForms(store, taxYear, channel);
  const blockers: PreflightIssue[] = [];
  const warnings: PreflightIssue[] = [];
  const seenPayers = new Set<string>();
  const seenRecipients = new Set<string>();

  if (forms.length === 0) {
    blockers.push({ severity: 'blocker', code: 'NO_ACTIVE_FORMS', entityId: 'batch', message: `No active ${channel} forms found for tax year ${taxYear}` });
  }
  for (const form of forms) {
    if (!seenPayers.has(form.payerId)) {
      seenPayers.add(form.payerId);
      inspectFormPayer(store, form.payerId, channel, blockers);
    }
    if (!seenRecipients.has(form.recipientId)) {
      seenRecipients.add(form.recipientId);
      inspectFormRecipient(store, form.recipientId, blockers, warnings);
    }
    checkFormSpecifics(store, form, warnings);
  }
  return { ok: blockers.length === 0, taxYear, channel, formCount: forms.length, blockers, warnings };
}

/** Assert that preflight passes with zero blockers before allowing any IRS/SSA export. */
export function assertPreflightPassed(report: PreflightReport): void {
  if (!report.ok) {
    const first = report.blockers[0];
    fail('PREFLIGHT_BLOCKED', `Preflight failed with ${report.blockers.length} blocker(s): ${first?.code ?? 'BLOCKED'} (${first?.message ?? ''})`);
  }
}
