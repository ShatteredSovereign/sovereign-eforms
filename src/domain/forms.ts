/**
 * Information return lifecycle (Original, Corrected, Void) and W-3 aggregation.
 */
import { assertSafeId, assertTaxYear, fail, sumCents, type TaxYear } from '../core/index.ts';
import { appendAudit } from './audit.ts';
import { resolveFilingClientId, resolveFilingEngagementId } from './client-link.ts';
import { validateFormPayload } from './forms-validate.ts';
import type { EformsStore, FilingRecord, FormPayload, FormW2Payload, PayerRecord, W3Summary } from './types.ts';

/** Input required to record a new original information return. */
export interface RecordFormInput {
  readonly id: string;
  readonly taxYear: TaxYear;
  readonly payerId: string;
  readonly recipientId: string;
  readonly payload: FormPayload;
  readonly clientId?: string;
  readonly engagementId?: string;
}

function requirePayer(store: EformsStore, payerId: string): PayerRecord {
  const payer = store.payers.find((p) => p.id === payerId);
  if (payer === undefined) fail('NOT_FOUND', `Payer not found: ${payerId}`);
  return payer;
}

function assertPayerAndRecipientExist(store: EformsStore, payerId: string, recipientId: string): PayerRecord {
  const payer = requirePayer(store, payerId);
  if (!store.recipients.some((r) => r.id === recipientId)) {
    fail('NOT_FOUND', `Recipient not found: ${recipientId}`);
  }
  return payer;
}

function filingClientFields(
  payer: PayerRecord,
  input: { readonly clientId?: string; readonly engagementId?: string },
): Pick<FilingRecord, 'clientId' | 'engagementId'> {
  const clientId = resolveFilingClientId(payer, input.clientId);
  const engagementId = resolveFilingEngagementId(payer, input.engagementId);
  return {
    ...(clientId !== undefined ? { clientId } : {}),
    ...(engagementId !== undefined ? { engagementId } : {}),
  };
}

/** Record a new original information return (1099, 1098, or W-2) with audit trail. */
export function recordForm(store: EformsStore, input: RecordFormInput): FilingRecord {
  const id = assertSafeId(input.id, 'form.id');
  const taxYear = assertTaxYear(input.taxYear);
  const payerId = assertSafeId(input.payerId, 'payerId');
  const recipientId = assertSafeId(input.recipientId, 'recipientId');
  if (store.forms.some((f) => f.id === id)) {
    fail('INVALID_INPUT', `Duplicate form id: ${id}`);
  }
  const payer = assertPayerAndRecipientExist(store, payerId, recipientId);
  validateFormPayload(input.payload);
  const rec: FilingRecord = {
    id,
    taxYear,
    payerId,
    recipientId,
    status: 'original',
    isCorrection: false,
    createdAt: new Date().toISOString(),
    payload: input.payload,
    ...filingClientFields(payer, input),
  };
  store.forms.push(rec);
  appendAudit(store, 'FORM_RECORDED', id, `Recorded ${input.payload.formType} (${taxYear}) for ${recipientId}`);
  return rec;
}

/** Issue a corrected return superseding an existing original or corrected return. */
export function correctForm(
  store: EformsStore,
  originalFormId: string,
  newFormId: string,
  newPayload: FormPayload,
): FilingRecord {
  const orig = store.forms.find((f) => f.id === originalFormId);
  if (orig === undefined) {
    fail('NOT_FOUND', `Original form not found: ${originalFormId}`);
  }
  if (orig.payload.formType !== newPayload.formType) {
    fail('INVALID_INPUT', `Cannot correct ${orig.payload.formType} with ${newPayload.formType}`);
  }
  const id = assertSafeId(newFormId, 'newFormId');
  if (store.forms.some((f) => f.id === id)) {
    fail('INVALID_INPUT', `Duplicate form id: ${id}`);
  }
  validateFormPayload(newPayload);
  const payer = requirePayer(store, orig.payerId);
  const corrected: FilingRecord = {
    id,
    taxYear: orig.taxYear,
    payerId: orig.payerId,
    recipientId: orig.recipientId,
    status: 'corrected',
    isCorrection: true,
    supersedesFormId: orig.id,
    createdAt: new Date().toISOString(),
    payload: newPayload,
    ...filingClientFields(payer, orig),
  };
  store.forms.push(corrected);
  appendAudit(store, 'FORM_CORRECTED', id, `Corrected ${orig.payload.formType} superseding ${orig.id}`);
  return corrected;
}

/** Mark an existing form as void (non-destructive; retained for audit trail). */
export function voidForm(store: EformsStore, formId: string, reason: string): FilingRecord {
  const idx = store.forms.findIndex((f) => f.id === formId);
  const existing = idx >= 0 ? store.forms[idx] : undefined;
  if (existing === undefined) {
    fail('NOT_FOUND', `Form not found: ${formId}`);
  }
  const voided: FilingRecord = { ...existing, status: 'void' };
  store.forms[idx] = voided;
  appendAudit(store, 'FORM_VOIDED', formId, `Voided ${existing.payload.formType}: ${reason}`);
  return voided;
}

/** Return active (non-void) forms for a given tax year, optionally filtered by channel. */
export function getActiveForms(
  store: EformsStore,
  taxYear: TaxYear,
  channel: 'iris' | 'efw2' | 'all' = 'all',
): FilingRecord[] {
  return store.forms.filter((f) => {
    if (f.taxYear !== taxYear || f.status === 'void') return false;
    if (channel === 'efw2') return f.payload.formType === 'W-2';
    if (channel === 'iris') return f.payload.formType !== 'W-2';
    return true;
  });
}

/** Aggregate W-3 Transmittal totals across all active W-2 records for a payer and tax year. */
export function buildW3Summary(store: EformsStore, payerId: string, taxYear: TaxYear): W3Summary {
  const w2s = getActiveForms(store, taxYear, 'efw2')
    .filter((f) => f.payerId === payerId)
    .map((f) => f.payload as FormW2Payload);
  return {
    taxYear,
    payerId,
    w2Count: w2s.length,
    wagesTipsOtherCents: sumCents(w2s.map((w) => w.wagesTipsOtherCents)),
    federalIncomeTaxWithheldCents: sumCents(w2s.map((w) => w.federalIncomeTaxWithheldCents)),
    socialSecurityWagesCents: sumCents(w2s.map((w) => w.socialSecurityWagesCents)),
    socialSecurityTaxWithheldCents: sumCents(w2s.map((w) => w.socialSecurityTaxWithheldCents)),
    medicareWagesCents: sumCents(w2s.map((w) => w.medicareWagesCents)),
    medicareTaxWithheldCents: sumCents(w2s.map((w) => w.medicareTaxWithheldCents)),
    stateWagesCents: sumCents(w2s.map((w) => w.stateWagesCents ?? 0)),
    stateIncomeTaxCents: sumCents(w2s.map((w) => w.stateIncomeTaxCents ?? 0)),
  };
}
