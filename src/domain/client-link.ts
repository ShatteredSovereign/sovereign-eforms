/**
 * Client-file identity helpers: optional clientId validation, filing inheritance,
 * and client-scoped queries across payers, recipients, and multi-year filings.
 */
import { assertSafeId, fail, type TaxYear } from '../core/index.ts';
import type { EformsStore, FilingRecord, PayerRecord, RecipientRecord } from './types.ts';

/** Validate an optional client or engagement identifier when present. */
export function optionalSafeId(raw: string | undefined, label: string): string | undefined {
  if (raw === undefined) return undefined;
  const trimmed = raw.trim();
  if (trimmed.length === 0) return undefined;
  return assertSafeId(trimmed, label);
}

/** Resolve a filing clientId from an explicit value or the linked payer, failing closed on conflict. */
export function resolveFilingClientId(
  payer: PayerRecord,
  explicitClientId: string | undefined,
): string | undefined {
  const explicit = optionalSafeId(explicitClientId, 'filing.clientId');
  const inherited = optionalSafeId(payer.clientId, 'payer.clientId');
  if (explicit !== undefined && inherited !== undefined && explicit !== inherited) {
    fail('INVALID_INPUT', `filing.clientId ${explicit} conflicts with payer.clientId ${inherited}`);
  }
  return explicit ?? inherited;
}

/** Resolve a filing engagementId from an explicit value or the linked payer. */
export function resolveFilingEngagementId(
  payer: PayerRecord,
  explicitEngagementId: string | undefined,
): string | undefined {
  const explicit = optionalSafeId(explicitEngagementId, 'filing.engagementId');
  const inherited = optionalSafeId(payer.engagementId, 'payer.engagementId');
  if (explicit !== undefined && inherited !== undefined && explicit !== inherited) {
    fail('INVALID_INPUT', `filing.engagementId ${explicit} conflicts with payer.engagementId ${inherited}`);
  }
  return explicit ?? inherited;
}

/** True when a record's clientId exactly matches the requested client file. */
export function recordBelongsToClient(recordClientId: string | undefined, clientId: string): boolean {
  return recordClientId === clientId;
}

/** True when a filing is tagged to the given client. Untagged filings stay isolated. */
export function filingBelongsToClient(_store: EformsStore, filing: FilingRecord, clientId: string): boolean {
  return recordBelongsToClient(filing.clientId, clientId);
}

/**
 * Look up a payer, recipient, or filing by file id AND clientId.
 * A colliding id owned by another client is never returned.
 */
export function findOwnedRecord<T extends { readonly id: string; readonly clientId?: string }>(
  rows: readonly T[],
  fileId: string,
  clientId: string,
): T | undefined {
  const id = assertSafeId(fileId, 'fileId');
  const owner = assertSafeId(clientId, 'clientId');
  return rows.find((row) => row.id === id && row.clientId === owner);
}

/** True when any payer, recipient, filing, rollover, or attachment is tagged to the client. */
export function clientFileExists(store: EformsStore, clientId: string): boolean {
  const id = assertSafeId(clientId, 'clientId');
  if (store.payers.some((p) => p.clientId === id)) return true;
  if (store.recipients.some((r) => r.clientId === id)) return true;
  if (store.forms.some((f) => f.clientId === id)) return true;
  if (store.rollovers.some((r) => r.clientId === id)) return true;
  return store.attachments.some((a) => a.clientId === id);
}

/** List payers linked to a client file. */
export function listClientPayers(store: EformsStore, clientId: string): PayerRecord[] {
  const id = assertSafeId(clientId, 'clientId');
  return store.payers.filter((p) => p.clientId === id);
}

/** List recipients whose clientId exactly matches the client file. */
export function listClientRecipients(store: EformsStore, clientId: string): RecipientRecord[] {
  const id = assertSafeId(clientId, 'clientId');
  return store.recipients.filter((r) => r.clientId === id);
}

/** List multi-year filing history for a client, optionally filtered by tax year. */
export function listClientFilings(store: EformsStore, clientId: string, taxYear?: TaxYear): FilingRecord[] {
  const id = assertSafeId(clientId, 'clientId');
  return store.forms.filter((f) => {
    if (!filingBelongsToClient(store, f, id)) return false;
    return taxYear === undefined || f.taxYear === taxYear;
  });
}

/** Distinct tax years present in a client's filing history, ascending. */
export function listClientYears(store: EformsStore, clientId: string): TaxYear[] {
  const years = new Set(listClientFilings(store, clientId).map((f) => f.taxYear));
  return [...years].sort((a, b) => a - b);
}

/** Bind a payer to a client file, failing closed if the payer already belongs to another client. */
export function bindPayerClient(store: EformsStore, payerId: string, clientId: string): PayerRecord {
  const pid = assertSafeId(payerId, 'payerId');
  const cid = assertSafeId(clientId, 'clientId');
  const idx = store.payers.findIndex((p) => p.id === pid);
  const payer = idx >= 0 ? store.payers[idx] : undefined;
  if (payer === undefined) fail('NOT_FOUND', `Payer not found: ${pid}`);
  if (payer.clientId !== undefined && payer.clientId !== cid) {
    fail('INVALID_INPUT', `Payer ${pid} is already bound to client ${payer.clientId}`);
  }
  const bound: PayerRecord = { ...payer, clientId: cid };
  store.payers[idx] = bound;
  return bound;
}
