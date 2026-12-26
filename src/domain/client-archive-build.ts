/**
 * Nested client-binder record builders. Isolation is exact clientId match only.
 */
import { sumCents, type TaxYear } from '../core/index.ts';
import { buildClient1096Totals, type Client1096Totals } from './client-archive-totals.ts';
import { findOwnedRecord, listClientFilings, listClientPayers } from './client-link.ts';
import type {
  ClientYearRolloverRecord,
  EformsStore,
  FilingRecord,
  FormW2Payload,
  PayerRecord,
  RecipientRecord,
  W3Summary,
} from './types.ts';

/** Nested filing copied into a masked client archive, including form payload boxes. */
export interface ArchiveFilingRecord {
  readonly id: string;
  readonly taxYear: TaxYear;
  readonly formType: string;
  readonly status: string;
  readonly payerId: string;
  readonly recipientId: string;
  readonly isCorrection: boolean;
  readonly clientId: string;
  readonly payload: FilingRecord['payload'];
}

/** Nested IRIS or EFW2 channel record inside a year binder. */
export interface ArchiveChannelRecord {
  readonly channel: 'iris' | 'efw2';
  readonly formId: string;
  readonly formType: string;
  readonly payerId: string;
  readonly recipientId: string;
  readonly payload: FilingRecord['payload'];
}

/** One tax-year binder with nested filings and IRIS/EFW2 channel records. */
export interface YearBinder {
  readonly taxYear: TaxYear;
  readonly filings: readonly ArchiveFilingRecord[];
  readonly iris: readonly ArchiveChannelRecord[];
  readonly efw2: readonly ArchiveChannelRecord[];
  readonly w3: readonly W3Summary[];
  readonly form1096: Client1096Totals;
}

function filingOwnedByClient(store: EformsStore, filing: FilingRecord, clientId: string): boolean {
  if (filing.clientId !== clientId) return false;
  if (findOwnedRecord(store.payers, filing.payerId, clientId) === undefined) return false;
  return findOwnedRecord(store.recipients, filing.recipientId, clientId) !== undefined;
}

function w2Payloads(filings: readonly FilingRecord[], payerId: string): FormW2Payload[] {
  return filings
    .filter((f) => f.payerId === payerId && f.status !== 'void' && f.payload.formType === 'W-2')
    .map((f) => f.payload as FormW2Payload);
}

function w3FromFilings(taxYear: TaxYear, payerId: string, filings: readonly FilingRecord[]): W3Summary {
  const w2s = w2Payloads(filings, payerId);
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

function isolatedW3(taxYear: TaxYear, payerIds: readonly string[], filings: readonly FilingRecord[]): W3Summary[] {
  return payerIds.map((payerId) => w3FromFilings(taxYear, payerId, filings)).filter((s) => s.w2Count > 0);
}

function toArchiveFiling(filing: FilingRecord, clientId: string): ArchiveFilingRecord {
  return {
    id: filing.id,
    taxYear: filing.taxYear,
    formType: filing.payload.formType,
    status: filing.status,
    payerId: filing.payerId,
    recipientId: filing.recipientId,
    isCorrection: filing.isCorrection,
    clientId,
    payload: filing.payload,
  };
}

function toChannel(filing: FilingRecord, channel: 'iris' | 'efw2'): ArchiveChannelRecord {
  return {
    channel,
    formId: filing.id,
    formType: filing.payload.formType,
    payerId: filing.payerId,
    recipientId: filing.recipientId,
    payload: filing.payload,
  };
}

/** Client filings whose payer and recipient also belong to the same client. */
export function isolatedClientFilings(store: EformsStore, clientId: string, taxYear?: TaxYear): FilingRecord[] {
  return listClientFilings(store, clientId, taxYear).filter((f) => filingOwnedByClient(store, f, clientId));
}

/** Build one year binder with nested masked-ready filings and channel records. */
export function yearBinder(store: EformsStore, clientId: string, taxYear: TaxYear): YearBinder {
  const filings = isolatedClientFilings(store, clientId, taxYear);
  const payerIds = listClientPayers(store, clientId).map((p) => p.id);
  return {
    taxYear,
    filings: filings.map((f) => toArchiveFiling(f, clientId)),
    iris: filings.filter((f) => f.payload.formType !== 'W-2').map((f) => toChannel(f, 'iris')),
    efw2: filings.filter((f) => f.payload.formType === 'W-2').map((f) => toChannel(f, 'efw2')),
    w3: isolatedW3(taxYear, payerIds, filings),
    form1096: buildClient1096Totals(taxYear, filings),
  };
}

/** Rollover provenance rows that belong exactly to this client. */
export function clientRollovers(store: EformsStore, clientId: string): ClientYearRolloverRecord[] {
  return store.rollovers.filter((r) => r.clientId === clientId);
}

/** Snapshot payer rows for archive export (masking happens in the recursive walk). */
export function archivePayers(payers: readonly PayerRecord[]): PayerRecord[] {
  return payers.map((p) => ({ ...p }));
}

/** Snapshot recipient rows for archive export (masking happens in the recursive walk). */
export function archiveRecipients(recipients: readonly RecipientRecord[]): RecipientRecord[] {
  return recipients.map((r) => ({ ...r }));
}
