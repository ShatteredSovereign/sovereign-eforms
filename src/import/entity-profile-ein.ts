/**
 * EIN and contact readers for sovereign.entity-profile.v1, including canonical
 * `taxIds.ein` and nested `contact.phone` / `contact.email` fields.
 */
import { fail, stripBidiAndControl } from '../core/index.ts';
import { assertPartyTin } from '../domain/identity.ts';
import { formatTin } from '../domain/tin.ts';
import { maskProfileEin } from './entity-profile-read.ts';
import { asProfileObject, optionalProfileString } from './entity-profile-shape.ts';

const EIN_FORMAT = /^(?:\d{9}|\d{2}-\d{7})$/;

function normalizeEinValue(raw: string): string {
  const cleaned = stripBidiAndControl(raw);
  if (!EIN_FORMAT.test(cleaned)) {
    fail('TIN_INVALID', `ein must be 9 digits or XX-XXXXXXX (${maskProfileEin(cleaned)})`);
  }
  const digits = assertPartyTin(cleaned, 'EIN');
  return formatTin(digits, 'EIN');
}

function optionalEinField(raw: unknown, key: 'ein' | 'tin'): string | undefined {
  const value = optionalProfileString(raw, key);
  return value === undefined ? undefined : normalizeEinValue(value);
}

function taxIdsRecord(raw: unknown): Record<string, unknown> | undefined {
  const taxIds = asProfileObject(raw, 'entity-profile')['taxIds'];
  if (taxIds === undefined || taxIds === null) return undefined;
  return asProfileObject(taxIds, 'taxIds');
}

function optionalTaxIdsEin(raw: unknown): string | undefined {
  const taxIds = taxIdsRecord(raw);
  if (taxIds === undefined) return undefined;
  const value = optionalProfileString(taxIds, 'ein');
  return value === undefined ? undefined : normalizeEinValue(value);
}

function assertSameEin(left: string | undefined, right: string | undefined): void {
  if (left === undefined || right === undefined || left === right) return;
  fail('TIN_INVALID', 'ein and tin must match');
}

function collectEin(raw: unknown): string | undefined {
  const flatEin = optionalEinField(raw, 'ein');
  const flatTin = optionalEinField(raw, 'tin');
  assertSameEin(flatEin, flatTin);
  const nested = optionalTaxIdsEin(raw);
  const flat = flatEin ?? flatTin;
  assertSameEin(flat, nested);
  return flat ?? nested;
}

/** Read optional ein/tin/taxIds.ein from party or root; mismatches fail closed. */
export function readProfileEin(party: unknown, root: unknown): string | undefined {
  const partyEin = collectEin(party);
  if (party === root) return partyEin;
  const rootEin = collectEin(root);
  assertSameEin(partyEin, rootEin);
  return partyEin ?? rootEin;
}

function contactRecord(raw: unknown): Record<string, unknown> | undefined {
  const contact = asProfileObject(raw, 'entity-profile')['contact'];
  if (contact === undefined || contact === null) return undefined;
  return asProfileObject(contact, 'contact');
}

function optionalContactString(raw: unknown, key: 'phone' | 'email'): string | undefined {
  const contact = contactRecord(raw);
  return contact === undefined ? undefined : optionalProfileString(contact, key);
}

function firstPartyRootContact(party: unknown, root: unknown, key: 'phone' | 'email'): string | undefined {
  const direct = optionalProfileString(party, key) ?? optionalContactString(party, key);
  if (direct !== undefined || party === root) return direct;
  return optionalProfileString(root, key) ?? optionalContactString(root, key);
}

/** Read optional phone from party, contact, or root. */
export function readProfilePhone(party: unknown, root: unknown): string | undefined {
  return firstPartyRootContact(party, root, 'phone');
}

/** Read optional email from party, contact, or root. */
export function readProfileEmail(party: unknown, root: unknown): string | undefined {
  return firstPartyRootContact(party, root, 'email');
}
