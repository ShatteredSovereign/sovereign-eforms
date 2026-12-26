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

function payerById(store: EformsStore, payerId: string): PayerRecord | undefined {
  return store.payers.find((p) => p.id === payerId);
}

/** True when a filing is linked to the given client via the form or its payer. */
export function filingBelongsToClient(store: EformsStore, filing: FilingRecord, clientId: string): boolean {
  if (filing.clientId === clientId) return true;
  return payerById(store, filing.payerId)?.clientId === clientId;
}

/** List payers linked to a client file. */
export function listClientPayers(store: EformsStore, clientId: string): PayerRecord[] {
  const id = assertSafeId(clientId, 'clientId');
  return store.payers.filter((p) => p.clientId === id);
}

/** List recipients linked to a client file directly or through a client filing. */
export function listClientRecipients(store: EformsStore, clientId: string): RecipientRecord[] {
  const id = assertSafeId(clientId, 'clientId');
  const filingRecipientIds = new Set(
    store.forms.filter((f) => filingBelongsToClient(store, f, id)).map((f) => f.recipientId),
  );
  return store.recipients.filter((r) => r.clientId === id || filingRecipientIds.has(r.id));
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
