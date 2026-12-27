/**
 * Single-line US address parser for sovereign.entity-profile.v1 string addresses.
 */
const US_SINGLE_LINE = /^(.+),\s*([^,]+?)(?:,)?\s+([A-Za-z]{2})\s+(\d{5}(?:-\d{4})?)$/;

/** Canonical fields recovered from a single-line US mailing address. */
export interface SingleLineProfileAddress {
  readonly line1: string;
  readonly city: string;
  readonly state: string;
  readonly postalCode: string;
}

/** Parse a single-line US address into canonical line1/city/state/postalCode fields. */
export function parseUsSingleLineAddress(raw: string): SingleLineProfileAddress | undefined {
  const match = US_SINGLE_LINE.exec(raw);
  if (match === null) return undefined;
  const line1 = (match[1] ?? '').trim();
  const city = (match[2] ?? '').trim();
  const state = (match[3] ?? '').toUpperCase();
  const postalCode = match[4] ?? '';
  if (line1.length === 0 || city.length === 0) return undefined;
  return { line1, city, state, postalCode };
}
