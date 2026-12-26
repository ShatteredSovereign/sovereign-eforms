/**
 * Fail-closed pre-filing gate for IRS IRIS XML and SSA EFW2 transmissions.
 */
import { fail, type TaxYear } from '../core/index.ts';
import { getActiveForms } from './forms.ts';
import { checkPayer, checkRecipient } from './preflight-party.ts';
import { evaluateFormReportability } from './reportability.ts';
import { getTaxYearRules } from './tax-year-rules.ts';
import type {
  EformsStore,
  FilingRecord,
  FormW2Payload,
  PreflightIssue,
  PreflightReport,
} from './types.ts';

const BPS_SCALE = 10_000;
const HALF_BPS = 5_000;
const TAX_TOLERANCE_CENTS = 200;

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

interface PreflightSink {
  readonly blockers: PreflightIssue[];
  readonly warnings: PreflightIssue[];
}

function inspectFormPayer(
  store: EformsStore,
  payerId: string,
  channel: 'iris' | 'efw2' | 'all',
  sink: PreflightSink,
): void {
  const payer = store.payers.find((p) => p.id === payerId);
  if (payer === undefined) {
    sink.blockers.push({ severity: 'blocker', code: 'PAYER_MISSING', entityId: payerId, message: 'Referenced payer missing' });
    return;
  }
  checkPayer(payer, channel, sink.blockers, sink.warnings);
}

function inspectFormRecipient(store: EformsStore, recipientId: string, sink: PreflightSink): void {
  const rec = store.recipients.find((r) => r.id === recipientId);
  if (rec === undefined) {
    sink.blockers.push({ severity: 'blocker', code: 'RECIPIENT_MISSING', entityId: recipientId, message: 'Referenced recipient missing' });
    return;
  }
  checkRecipient(rec, sink.blockers, sink.warnings);
}

/** Run fail-closed preflight validation across payers, recipients, and active forms. */
export function runPreflight(
  store: EformsStore,
  taxYear: TaxYear,
  channel: 'iris' | 'efw2' | 'all' = 'all',
): PreflightReport {
  const forms = getActiveForms(store, taxYear, channel);
  const sink: PreflightSink = { blockers: [], warnings: [] };
  const seenPayers = new Set<string>();
  const seenRecipients = new Set<string>();

  if (forms.length === 0) {
    sink.blockers.push({ severity: 'blocker', code: 'NO_ACTIVE_FORMS', entityId: 'batch', message: `No active ${channel} forms found for tax year ${taxYear}` });
  }
  for (const form of forms) {
    if (!seenPayers.has(form.payerId)) {
      seenPayers.add(form.payerId);
      inspectFormPayer(store, form.payerId, channel, sink);
    }
    if (!seenRecipients.has(form.recipientId)) {
      seenRecipients.add(form.recipientId);
      inspectFormRecipient(store, form.recipientId, sink);
    }
    checkFormSpecifics(store, form, sink.warnings);
  }
  return { ok: sink.blockers.length === 0, taxYear, channel, formCount: forms.length, blockers: sink.blockers, warnings: sink.warnings };
}

/** Assert that preflight passes with zero blockers before allowing any IRS/SSA export. */
export function assertPreflightPassed(report: PreflightReport): void {
  if (!report.ok) {
    const first = report.blockers[0];
    fail('PREFLIGHT_BLOCKED', `Preflight failed with ${report.blockers.length} blocker(s): ${first?.code ?? 'BLOCKED'} (${first?.message ?? ''})`);
  }
}
