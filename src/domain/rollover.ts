/**
 * Year-over-year client rollover: carry party identity into the next tax year
 * without mutating or deleting prior-year FilingRecords.
 */
import { createHash } from 'node:crypto';
import { assertTaxYear, fail, type TaxYear } from '../core/index.ts';
import { appendAudit } from './audit.ts';
import { optionalSafeId } from './client-link.ts';
import { collectPartyIds, newIds, ownedCarriedIds } from './rollover-carry.ts';
import type { ClientYearRolloverRecord, EformsStore } from './types.ts';

/** Input for rolling a client file (or the whole store) into the next tax year. */
export interface RolloverClientYearInput {
  readonly clientId?: string;
  readonly fromYear: TaxYear;
  readonly toYear: TaxYear;
}

/** Result of an idempotent client-year rollover. */
export interface RolloverClientYearResult {
  readonly alreadyRolledOver: boolean;
  readonly record: ClientYearRolloverRecord;
  readonly addedPayerIds: readonly string[];
  readonly addedRecipientIds: readonly string[];
}

function rolloverKey(clientId: string | undefined, fromYear: TaxYear, toYear: TaxYear): string {
  return `${clientId ?? '*'}|${fromYear}|${toYear}`;
}

function recordKey(rec: ClientYearRolloverRecord): string {
  return rolloverKey(rec.clientId, rec.fromYear, rec.toYear);
}

function hashRollover(rec: Omit<ClientYearRolloverRecord, 'hash'>): string {
  const canonical = JSON.stringify([
    rec.fromYear,
    rec.toYear,
    rec.clientId ?? '',
    rec.carriedPayerIds,
    rec.carriedRecipientIds,
    rec.rolledOverAt,
  ]);
  return createHash('sha256').update(canonical).digest('hex');
}

function assertYearAdvance(fromYear: TaxYear, toYear: TaxYear): void {
  if (toYear <= fromYear) {
    fail('INVALID_INPUT', `toYear ${toYear} must be after fromYear ${fromYear}`);
  }
}

/** Stable file id for a rollover provenance row. */
export function rolloverFileId(fromYear: TaxYear, toYear: TaxYear): string {
  return `${fromYear}-${toYear}`;
}

/**
 * Look up a rollover by file id AND clientId.
 * A colliding from/to pair owned by another client is never returned.
 */
export function findOwnedRollover(
  rows: readonly ClientYearRolloverRecord[],
  fileId: string,
  clientId: string,
): ClientYearRolloverRecord | undefined {
  const id = fileId.trim();
  const owner = clientId.trim();
  return rows.find((row) => rolloverFileId(row.fromYear, row.toYear) === id && row.clientId === owner);
}

function findExisting(
  store: EformsStore,
  clientId: string | undefined,
  fromYear: TaxYear,
  toYear: TaxYear,
): ClientYearRolloverRecord | undefined {
  if (clientId !== undefined) return findOwnedRollover(store.rollovers, rolloverFileId(fromYear, toYear), clientId);
  const key = rolloverKey(clientId, fromYear, toYear);
  return store.rollovers.find((r) => recordKey(r) === key && r.clientId === undefined);
}

function writeRollover(store: EformsStore, rec: ClientYearRolloverRecord, existingIdx: number): void {
  if (existingIdx >= 0) store.rollovers[existingIdx] = rec;
  else store.rollovers.push(rec);
}

function buildRecord(
  years: { fromYear: TaxYear; toYear: TaxYear },
  clientId: string | undefined,
  payerIds: readonly string[],
  recipientIds: readonly string[],
): ClientYearRolloverRecord {
  const rolledOverAt = new Date().toISOString();
  const base: Omit<ClientYearRolloverRecord, 'hash'> = {
    fromYear: years.fromYear,
    toYear: years.toYear,
    ...(clientId !== undefined ? { clientId } : {}),
    carriedPayerIds: payerIds,
    carriedRecipientIds: recipientIds,
    rolledOverAt,
  };
  return { ...base, hash: hashRollover(base) };
}

/**
 * Carry client payers, recipients, addresses, TINs, entity types, and W-9 statuses
 * into `toYear`. Prior-year forms, corrections, and the audit log stay immutable.
 */
export function rolloverClientYear(store: EformsStore, input: RolloverClientYearInput): RolloverClientYearResult {
  const fromYear = assertTaxYear(input.fromYear);
  const toYear = assertTaxYear(input.toYear);
  assertYearAdvance(fromYear, toYear);
  const clientId = optionalSafeId(input.clientId, 'clientId');
  const parties = collectPartyIds(store, clientId);
  const existing = findExisting(store, clientId, fromYear, toYear);
  const idempotent = idempotentResult(store, existing, parties, clientId);
  if (idempotent !== undefined) return idempotent;
  return commitRollover(store, { fromYear, toYear, clientId, parties, existing });
}

function idempotentResult(
  store: EformsStore,
  existing: ClientYearRolloverRecord | undefined,
  parties: { payerIds: string[]; recipientIds: string[] },
  clientId: string | undefined,
): RolloverClientYearResult | undefined {
  if (existing === undefined) return undefined;
  const carriedPayerIds = ownedCarriedIds(store, existing.carriedPayerIds, clientId, 'payer');
  const carriedRecipientIds = ownedCarriedIds(store, existing.carriedRecipientIds, clientId, 'recipient');
  if (newIds(carriedPayerIds, parties.payerIds).length > 0) return undefined;
  if (newIds(carriedRecipientIds, parties.recipientIds).length > 0) return undefined;
  return {
    alreadyRolledOver: true,
    record: { ...existing, carriedPayerIds, carriedRecipientIds },
    addedPayerIds: [],
    addedRecipientIds: [],
  };
}

function commitRollover(
  store: EformsStore,
  input: {
    fromYear: TaxYear;
    toYear: TaxYear;
    clientId: string | undefined;
    parties: { payerIds: string[]; recipientIds: string[] };
    existing: ClientYearRolloverRecord | undefined;
  },
): RolloverClientYearResult {
  const { fromYear, toYear, clientId, parties, existing } = input;
  const priorPayers = existing === undefined ? [] : ownedCarriedIds(store, existing.carriedPayerIds, clientId, 'payer');
  const priorRecipients = existing === undefined
    ? []
    : ownedCarriedIds(store, existing.carriedRecipientIds, clientId, 'recipient');
  const addedPayerIds = existing === undefined ? parties.payerIds : newIds(priorPayers, parties.payerIds);
  const addedRecipientIds = existing === undefined ? parties.recipientIds : newIds(priorRecipients, parties.recipientIds);
  const record = buildRecord({ fromYear, toYear }, clientId, parties.payerIds, parties.recipientIds);
  const key = rolloverKey(clientId, fromYear, toYear);
  const existingIdx = store.rollovers.findIndex((r) => recordKey(r) === key && r.clientId === clientId);
  writeRollover(store, record, existingIdx);
  store.settings = { ...store.settings, taxYear: toYear };
  const scope = clientId ?? 'store';
  appendAudit(store, 'CLIENT_YEAR_ROLLOVER', scope, `Rolled ${scope} from ${fromYear} to ${toYear}`);
  return { alreadyRolledOver: false, record, addedPayerIds, addedRecipientIds };
}
