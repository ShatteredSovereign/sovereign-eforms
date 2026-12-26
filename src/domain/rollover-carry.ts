/**
 * Client-scoped party collection and ownership filters for year rollover.
 */
import { findOwnedRecord, listClientPayers, listClientRecipients } from './client-link.ts';
import type { EformsStore } from './types.ts';

function sortedIds(ids: readonly string[]): string[] {
  return [...ids].sort((a, b) => a.localeCompare(b));
}

/** Collect payer and recipient ids that may carry into the next tax year. */
export function collectPartyIds(store: EformsStore, clientId: string | undefined): {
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
    recipientIds: sortedIds(ownedRecipientIds(store, clientId)),
  };
}

function ownedRecipientIds(store: EformsStore, clientId: string): string[] {
  return listClientRecipients(store, clientId)
    .filter((r) => recipientCarryOk(store, r.id, clientId))
    .map((r) => r.id);
}

function recipientCarryOk(store: EformsStore, recipientId: string, clientId: string): boolean {
  return store.forms.every((f) => recipientFormOk(store, f, recipientId, clientId));
}

function recipientFormOk(
  store: EformsStore,
  filing: { readonly recipientId: string; readonly clientId?: string; readonly payerId: string },
  recipientId: string,
  clientId: string,
): boolean {
  if (filing.recipientId !== recipientId) return true;
  return filingCarryOk(store, filing, clientId);
}

function filingCarryOk(
  store: EformsStore,
  filing: { readonly clientId?: string; readonly payerId: string },
  clientId: string,
): boolean {
  if (filing.clientId !== undefined && filing.clientId !== clientId) return false;
  if (findOwnedRecord(store.payers, filing.payerId, clientId) !== undefined) return true;
  const payer = store.payers.find((p) => p.id === filing.payerId);
  return payer?.clientId === undefined;
}

/** Keep only carried ids that still belong to the requested client file. */
export function ownedCarriedIds(
  store: EformsStore,
  ids: readonly string[],
  clientId: string | undefined,
  kind: 'payer' | 'recipient',
): string[] {
  if (clientId === undefined) return [...ids];
  if (kind === 'payer') return ids.filter((id) => findOwnedRecord(store.payers, id, clientId) !== undefined);
  return ids.filter((id) => findOwnedRecord(store.recipients, id, clientId) !== undefined);
}

/** Ids present now that were not previously carried. */
export function newIds(previous: readonly string[], current: readonly string[]): string[] {
  const seen = new Set(previous);
  return current.filter((id) => !seen.has(id));
}
