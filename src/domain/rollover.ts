/**
 * Year-over-year client rollover: carry party identity into the next tax year
 * without mutating or deleting prior-year FilingRecords.
 */
import { createHash } from 'node:crypto';
import { assertTaxYear, fail, type TaxYear } from '../core/index.ts';
import { appendAudit } from './audit.ts';
import { listClientPayers, listClientRecipients, optionalSafeId } from './client-link.ts';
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

function sortedIds(ids: readonly string[]): string[] {
  return [...ids].sort((a, b) => a.localeCompare(b));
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

function collectPartyIds(store: EformsStore, clientId: string | undefined): {
  payerIds: string[];
  recipientIds: string[];
} {
  if (clientId === undefined) {
    return {
      payerIds: sortedIds(store.payers.map((p) => p.id)),
      recipientIds: sortedIds(store.recipients.map((r) => r.id)),
    };
  }
  return {
    payerIds: sortedIds(listClientPayers(store, clientId).map((p) => p.id)),
    recipientIds: sortedIds(listClientRecipients(store, clientId).map((r) => r.id)),
  };
}

function newIds(previous: readonly string[], current: readonly string[]): string[] {
  const seen = new Set(previous);
  return current.filter((id) => !seen.has(id));
}

function assertYearAdvance(fromYear: TaxYear, toYear: TaxYear): void {
  if (toYear <= fromYear) {
    fail('INVALID_INPUT', `toYear ${toYear} must be after fromYear ${fromYear}`);
  }
}

function findExisting(
  store: EformsStore,
  clientId: string | undefined,
  fromYear: TaxYear,
  toYear: TaxYear,
): ClientYearRolloverRecord | undefined {
  const key = rolloverKey(clientId, fromYear, toYear);
  return store.rollovers.find((r) => recordKey(r) === key);
}

function writeRollover(store: EformsStore, rec: ClientYearRolloverRecord, existingIdx: number): void {
  if (existingIdx >= 0) store.rollovers[existingIdx] = rec;
  else store.rollovers.push(rec);
}

function buildRecord(
  input: RolloverClientYearInput,
  clientId: string | undefined,
  payerIds: readonly string[],
  recipientIds: readonly string[],
): ClientYearRolloverRecord {
  const rolledOverAt = new Date().toISOString();
  const base: Omit<ClientYearRolloverRecord, 'hash'> = {
    fromYear: input.fromYear,
    toYear: input.toYear,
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
  const addedPayerIds = existing === undefined ? parties.payerIds : newIds(existing.carriedPayerIds, parties.payerIds);
  const addedRecipientIds = existing === undefined
    ? parties.recipientIds
    : newIds(existing.carriedRecipientIds, parties.recipientIds);
  if (existing !== undefined && addedPayerIds.length === 0 && addedRecipientIds.length === 0) {
    return { alreadyRolledOver: true, record: existing, addedPayerIds: [], addedRecipientIds: [] };
  }
  const record = buildRecord({ ...input, fromYear, toYear }, clientId, parties.payerIds, parties.recipientIds);
  const existingIdx = store.rollovers.findIndex((r) => recordKey(r) === rolloverKey(clientId, fromYear, toYear));
  writeRollover(store, record, existingIdx);
  store.settings = { ...store.settings, taxYear: toYear };
  const scope = clientId ?? 'store';
  appendAudit(store, 'CLIENT_YEAR_ROLLOVER', scope, `Rolled ${scope} from ${fromYear} to ${toYear}`);
  return { alreadyRolledOver: false, record, addedPayerIds, addedRecipientIds };
}
