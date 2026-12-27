/**
 * Address parsers for sovereign.entity-profile.v1, including legacy street/zip aliases.
 */
import { fail, stripBidiAndControl } from '../core/index.ts';
import type { PostalAddress } from '../domain/types.ts';
import { asProfileObject, optionalProfileString } from './entity-profile-shape.ts';

/** Canonical postal address exposed by the shared entity profile. */
export interface EntityProfileAddress {
  readonly line1: string;
  readonly line2?: string;
  readonly city?: string;
  readonly state?: string;
  readonly postalCode?: string;
  readonly country?: string;
}

/** Parsed address plus the original JSON value for round-trip writes. */
export interface ParsedProfileAddress {
  readonly canonical: EntityProfileAddress;
  readonly filing?: PostalAddress;
  readonly raw: unknown;
}

function optionalAddressField(src: Record<string, unknown>, keys: readonly string[]): string | undefined {
  for (const key of keys) {
    const value = optionalProfileString(src, key);
    if (value !== undefined) return value;
  }
  return undefined;
}

function addressFromObject(src: Record<string, unknown>, raw: unknown): ParsedProfileAddress {
  const line1 = optionalAddressField(src, ['line1', 'street']);
  const line2 = optionalProfileString(src, 'line2');
  const city = optionalProfileString(src, 'city');
  const state = optionalProfileString(src, 'state');
  const postalCode = optionalAddressField(src, ['postalCode', 'zip']);
  const country = optionalProfileString(src, 'country');
  if (line1 === undefined) fail('INVALID_INPUT', 'address.line1 is required');
  const canonical: EntityProfileAddress = {
    line1,
    ...(line2 !== undefined ? { line2 } : {}),
    ...(city !== undefined ? { city } : {}),
    ...(state !== undefined ? { state } : {}),
    ...(postalCode !== undefined ? { postalCode } : {}),
    ...(country !== undefined ? { country } : {}),
  };
  const filing = filingAddressFrom(canonical, undefined);
  return filing === undefined ? { canonical, raw } : { canonical, filing, raw };
}

/** Map a canonical address onto the eForms PostalAddress shape when complete. */
export function filingAddressFrom(
  canonical: EntityProfileAddress,
  fallbackState: string | undefined,
): PostalAddress | undefined {
  const state = canonical.state ?? fallbackState;
  if (canonical.city === undefined || state === undefined || canonical.postalCode === undefined) {
    return undefined;
  }
  return {
    street: canonical.line1,
    city: canonical.city,
    state,
    zip: canonical.postalCode,
    ...(canonical.country !== undefined ? { country: canonical.country } : {}),
  };
}

function addressFromString(raw: string): ParsedProfileAddress {
  const line1 = stripBidiAndControl(raw);
  if (line1.length === 0) fail('INVALID_INPUT', 'address must be a non-empty string');
  return { canonical: { line1 }, raw };
}

function hasFlatAddress(party: Record<string, unknown>): boolean {
  return party['street'] !== undefined || party['line1'] !== undefined || party['zip'] !== undefined
    || party['postalCode'] !== undefined;
}

/** Parse canonical, legacy, flat, or string addresses. */
export function readProfileAddress(party: unknown): ParsedProfileAddress | undefined {
  const obj = asProfileObject(party, 'entity-profile');
  const nested = obj['address'];
  if (typeof nested === 'string') return addressFromString(nested);
  if (nested !== undefined && nested !== null) {
    if (typeof nested !== 'object' || Array.isArray(nested)) {
      fail('INVALID_INPUT', 'address must be a string or object');
    }
    return addressFromObject(asProfileObject(nested, 'address'), nested);
  }
  if (hasFlatAddress(obj)) return addressFromObject(obj, undefined);
  return undefined;
}
