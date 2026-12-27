/**
 * Fail-closed validator for sovereign.entity-profile.v1 documents.
 * Unknown schema versions, missing identity fields, and pollution keys are rejected.
 * Unknown additive keys are preserved on the cloned source document.
 */
import { assertNonEmptyText, EformsError, fail } from '../core/index.ts';
import type { PostalAddress } from '../domain/types.ts';
import {
  filingAddressFrom,
  readProfileAddress,
  type EntityProfileAddress,
} from './entity-profile-address.ts';
import {
  readAccountingMethod,
  readFiscalYearEnd,
  readProfileState,
  readTaxYear,
} from './entity-profile-calendar.ts';
import { readProfileEin, readProfileEmail, readProfilePhone } from './entity-profile-ein.ts';
import {
  ENTITY_PROFILE_SCHEMA,
  readDbaName,
  readEntityType,
  readLegalName,
  readOptionalId,
  readProfileSchema,
  requireProfileRoot,
  type EntityProfileEntityType,
} from './entity-profile-identity.ts';
import { maskedProfileMessage } from './entity-profile-read.ts';
import { readStateRegistrations, type EntityProfileStateRegistration } from './entity-profile-regs.ts';
import {
  cloneProfileJson,
  nestedProfileParty,
  optionalProfileEmail,
  optionalProfileId,
  optionalProfileString,
  optionalProfileTcc,
  putDefined,
  walkForbiddenProfileKeys,
} from './entity-profile-shape.ts';

export { ENTITY_PROFILE_SCHEMA } from './entity-profile-identity.ts';
export type { EntityProfileAddress } from './entity-profile-address.ts';
export type { EntityProfileEntityType } from './entity-profile-identity.ts';
export type { EntityProfileStateRegistration } from './entity-profile-regs.ts';

const MAX_PHONE_LEN = 20;

/** Validated payer/employer metadata extracted from an entity profile. */
export interface EntityProfile {
  schemaVersion: typeof ENTITY_PROFILE_SCHEMA;
  legalName: string;
  fiscalYearEnd: string;
  accountingMethod: 'cash' | 'accrual' | 'hybrid';
  ein?: string;
  address?: PostalAddress;
  canonicalAddress?: EntityProfileAddress;
  addressRaw?: unknown;
  dbaName?: string;
  phone?: string;
  email?: string;
  payerId?: string;
  irisTcc?: string;
  companyId?: string;
  clientId?: string;
  entityType?: EntityProfileEntityType;
  entityTypeRaw?: string;
  state?: string;
  taxYear?: number;
  stateRegistrations?: readonly EntityProfileStateRegistration[];
  source: Record<string, unknown>;
}

function parsedAddress(party: unknown, root: unknown): ReturnType<typeof readProfileAddress> {
  return readProfileAddress(party) ?? (party === root ? undefined : readProfileAddress(root));
}

function attachSource(profile: EntityProfile, source: Record<string, unknown>): EntityProfile {
  Object.defineProperty(profile, 'source', { value: source, enumerable: false });
  return profile;
}

function boundedPhone(raw: string | undefined): string | undefined {
  return raw === undefined ? undefined : assertNonEmptyText(raw, 'phone', MAX_PHONE_LEN);
}

function attachContact(profile: EntityProfile, party: unknown, root: unknown): void {
  putDefined(profile, 'dbaName', readDbaName(party, root));
  putDefined(profile, 'phone', boundedPhone(readProfilePhone(party, root)));
  putDefined(profile, 'email', optionalProfileEmail(readProfileEmail(party, root)));
  putDefined(profile, 'payerId', optionalProfileId(optionalProfileString(party, 'payerId') ?? optionalProfileString(party, 'id')));
  putDefined(profile, 'irisTcc', optionalProfileTcc(optionalProfileString(party, 'irisTcc') ?? optionalProfileString(party, 'tcc')));
  putDefined(profile, 'companyId', readOptionalId(party, root, 'companyId'));
  putDefined(profile, 'clientId', readOptionalId(party, root, 'clientId'));
}

function buildProfile(root: Record<string, unknown>, party: unknown, source: Record<string, unknown>): EntityProfile {
  const parsed = parsedAddress(party, root);
  const state = readProfileState(party, root, parsed?.canonical.state);
  const typed = readEntityType(party, root);
  const profile: EntityProfile = {
    schemaVersion: readProfileSchema(root),
    legalName: readLegalName(party, root),
    fiscalYearEnd: readFiscalYearEnd(party, root),
    accountingMethod: readAccountingMethod(party, root),
    source,
  };
  putDefined(profile, 'ein', readProfileEin(party, root));
  putDefined(profile, 'address', parsed === undefined ? undefined : filingAddressFrom(parsed.canonical, state));
  putDefined(profile, 'canonicalAddress', parsed?.canonical);
  putDefined(profile, 'addressRaw', parsed?.raw);
  attachContact(profile, party, root);
  putDefined(profile, 'entityType', typed.entityType);
  putDefined(profile, 'entityTypeRaw', typed.entityTypeRaw);
  putDefined(profile, 'state', state);
  putDefined(profile, 'taxYear', readTaxYear(party, root));
  putDefined(profile, 'stateRegistrations', readStateRegistrations(party, root));
  return attachSource(profile, source);
}

function parseProfile(raw: unknown): EntityProfile {
  walkForbiddenProfileKeys(raw);
  const root = requireProfileRoot(raw);
  const source = cloneProfileJson(root) as Record<string, unknown>;
  return buildProfile(root, nestedProfileParty(root), source);
}

/** Validate a parsed entity-profile document and return sanitized payer metadata. */
export function validateEntityProfile(raw: unknown): EntityProfile {
  try {
    return parseProfile(raw);
  } catch (err) {
    const message = err instanceof Error ? maskedProfileMessage(err.message) : 'Invalid entity-profile';
    if (err instanceof EformsError) fail(err.code, message);
    fail('INVALID_INPUT', message);
  }
}
