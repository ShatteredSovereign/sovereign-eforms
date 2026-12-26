/**
 * Fail-closed payer/recipient identity checks: USPS address, TIN, and entity/TIN pairing.
 */
import {
  assertNonEmptyText,
  assertStateCode,
  assertUsZipCode,
  fail,
  isUsCountryCode,
  stripBidiAndControl,
} from '../core/index.ts';
import { assertTinInputFormat, validateTin } from './tin.ts';
import type { PayeeEntityType } from './reportability.ts';
import type { PostalAddress, TinType } from './types.ts';

const MAX_STREET_LEN = 120;
const MAX_CITY_LEN = 60;
const MAX_FOREIGN_REGION_LEN = 40;
const MAX_FOREIGN_POSTAL_LEN = 16;
const COUNTRY_CODE_PATTERN = /^[A-Z]{2}$/;
const ENTITY_TYPES: ReadonlySet<string> = new Set(['individual', 'partnership', 'llc-partnership', 'c-corp', 's-corp']);
const TIN_TYPES: ReadonlySet<string> = new Set(['EIN', 'SSN', 'ITIN']);

/** True when the address is marked foreign or carries a non-US country code. */
export function isForeignAddress(address: PostalAddress): boolean {
  if (address.foreign === true) return true;
  return !isUsCountryCode(address.country);
}

function sanitizeUsAddress(address: PostalAddress): PostalAddress {
  return {
    street: assertNonEmptyText(address.street, 'address.street', MAX_STREET_LEN),
    city: assertNonEmptyText(address.city, 'address.city', MAX_CITY_LEN),
    state: assertStateCode(address.state, 'address.state'),
    zip: assertUsZipCode(address.zip, 'address.zip'),
  };
}

function sanitizeCountry(raw: string | undefined): string {
  const cleaned = stripBidiAndControl(raw ?? '').toUpperCase();
  if (!COUNTRY_CODE_PATTERN.test(cleaned) || isUsCountryCode(cleaned)) {
    fail('ADDRESS_INVALID', 'Foreign address requires a non-US ISO 3166-1 alpha-2 country code');
  }
  return cleaned;
}

function sanitizeForeignAddress(address: PostalAddress): PostalAddress {
  return {
    street: assertNonEmptyText(address.street, 'address.street', MAX_STREET_LEN),
    city: assertNonEmptyText(address.city, 'address.city', MAX_CITY_LEN),
    state: assertNonEmptyText(address.state, 'address.state', MAX_FOREIGN_REGION_LEN),
    zip: assertNonEmptyText(address.zip, 'address.zip', MAX_FOREIGN_POSTAL_LEN),
    country: sanitizeCountry(address.country),
    foreign: true,
  };
}

/** Sanitize and validate a payer or recipient postal address. */
export function sanitizePostalAddress(address: PostalAddress): PostalAddress {
  return isForeignAddress(address) ? sanitizeForeignAddress(address) : sanitizeUsAddress(address);
}

/** Return a diagnostic when a stored address would fail write-path validation. */
export function postalAddressIssue(address: PostalAddress): string | undefined {
  try {
    sanitizePostalAddress(address);
    return undefined;
  } catch (err) {
    return err instanceof Error ? err.message : 'Invalid address';
  }
}

/** Validate TIN type, format, IRS prefix rules, and return 9 digits. */
export function assertPartyTin(raw: string, tinType: TinType): string {
  if (!TIN_TYPES.has(tinType)) fail('TIN_INVALID', `Unsupported TIN type: ${tinType}`);
  const digits = assertTinInputFormat(raw, tinType);
  const check = validateTin(digits, tinType);
  if (!check.valid) fail('TIN_INVALID', check.reason ?? `Invalid ${tinType}`);
  return digits;
}

/** Reject mismatched TIN type versus individual vs entity classification. */
export function assertTinMatchesEntity(tinType: TinType, entityType: PayeeEntityType | undefined): void {
  if (entityType === undefined) return;
  if (!ENTITY_TYPES.has(entityType)) fail('INVALID_INPUT', `Unsupported entityType: ${entityType}`);
  if (entityType === 'individual' && tinType === 'EIN') {
    fail('TIN_INVALID', 'Individual recipients must use SSN or ITIN, not EIN');
  }
  if (entityType !== 'individual' && tinType !== 'EIN') {
    fail('TIN_INVALID', `Entity type ${entityType} requires an EIN`);
  }
}

/** Parse and validate an optional recipient entity classification. */
export function assertEntityType(raw: string | undefined): PayeeEntityType | undefined {
  if (raw === undefined || raw.trim().length === 0) return undefined;
  const cleaned = stripBidiAndControl(raw).toLowerCase();
  if (!ENTITY_TYPES.has(cleaned)) fail('INVALID_INPUT', `Unsupported entityType: ${raw}`);
  return cleaned as PayeeEntityType;
}
