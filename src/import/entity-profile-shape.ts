/**
 * Shared object, key, and field readers for sovereign.entity-profile.v1 documents.
 */
import { assertNonEmptyText, assertSafeId, fail, stripBidiAndControl } from '../core/index.ts';
import { sanitizePostalAddress } from '../domain/identity.ts';
import type { PostalAddress } from '../domain/types.ts';

const FORBIDDEN_KEYS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_EMAIL_LEN = 120;
const MAX_TCC_LEN = 10;

/** Require a JSON object and reject arrays or null. */
export function asProfileObject(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    fail('INVALID_INPUT', `${label} must be a JSON object`);
  }
  return value as Record<string, unknown>;
}

/** Walk nested JSON and reject prototype-pollution keys. */
export function walkForbiddenProfileKeys(value: unknown): void {
  if (Array.isArray(value)) {
    for (const item of value) walkForbiddenProfileKeys(item);
    return;
  }
  if (typeof value !== 'object' || value === null) return;
  for (const key of Object.keys(value)) {
    if (FORBIDDEN_KEYS.has(key)) fail('STORAGE_CORRUPT', `Forbidden JSON key detected: ${key}`);
    walkForbiddenProfileKeys((value as Record<string, unknown>)[key]);
  }
}

/** Read an optional trimmed string field. */
export function optionalProfileString(raw: unknown, key: string): string | undefined {
  const obj = asProfileObject(raw, 'entity-profile');
  const value = obj[key];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') fail('INVALID_INPUT', `${key} must be a string`);
  const cleaned = stripBidiAndControl(value);
  return cleaned.length === 0 ? undefined : cleaned;
}

/** Read a required trimmed string field. */
export function requiredProfileString(raw: unknown, key: string): string {
  const value = optionalProfileString(raw, key);
  if (value === undefined) fail('INVALID_INPUT', `Missing required entity-profile field: ${key}`);
  return value;
}

/** Prefer nested payer/employer objects; otherwise treat the root as the party. */
export function nestedProfileParty(raw: unknown): unknown {
  const root = asProfileObject(raw, 'entity-profile');
  const payer = root['payer'];
  const employer = root['employer'];
  if (payer !== undefined && employer !== undefined) {
    fail('INVALID_INPUT', 'entity-profile cannot include both payer and employer objects');
  }
  if (payer !== undefined) return asProfileObject(payer, 'payer');
  if (employer !== undefined) return asProfileObject(employer, 'employer');
  return root;
}

/** Read a nested or flat postal address from a profile party. */
export function readProfileAddress(raw: unknown): PostalAddress {
  const party = asProfileObject(raw, 'entity-profile');
  const nested = party['address'];
  const src = nested !== undefined ? asProfileObject(nested, 'address') : party;
  const country = optionalProfileString(src, 'country');
  return sanitizePostalAddress({
    street: requiredProfileString(src, 'street'),
    city: requiredProfileString(src, 'city'),
    state: requiredProfileString(src, 'state'),
    zip: requiredProfileString(src, 'zip'),
    ...(country !== undefined ? { country } : {}),
  });
}

/** Validate an optional profile email. */
export function optionalProfileEmail(raw: string | undefined): string | undefined {
  if (raw === undefined) return undefined;
  const email = assertNonEmptyText(raw, 'email', MAX_EMAIL_LEN);
  if (!EMAIL_PATTERN.test(email)) fail('INVALID_INPUT', 'email must be a valid address');
  return email;
}

/** Validate an optional profile payer id. */
export function optionalProfileId(raw: string | undefined): string | undefined {
  return raw === undefined ? undefined : assertSafeId(raw, 'payerId');
}

/** Validate an optional IRIS TCC. */
export function optionalProfileTcc(raw: string | undefined): string | undefined {
  return raw === undefined ? undefined : assertNonEmptyText(raw, 'irisTcc', MAX_TCC_LEN).toUpperCase();
}
