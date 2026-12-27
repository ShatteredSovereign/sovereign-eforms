/**
 * Fail-closed validator for sovereign.entity-profile.v1 documents.
 * Unknown schema versions, missing identity fields, and pollution keys are rejected.
 */
import { assertNonEmptyText, EformsError, fail } from '../core/index.ts';
import { assertPartyTin } from '../domain/identity.ts';
import type { PostalAddress } from '../domain/types.ts';
import { maskedProfileMessage } from './entity-profile-read.ts';
import {
  nestedProfileParty,
  optionalProfileEmail,
  optionalProfileId,
  optionalProfileString,
  optionalProfileTcc,
  asProfileObject,
  readProfileAddress,
  requiredProfileString,
  walkForbiddenProfileKeys,
} from './entity-profile-shape.ts';

/** Canonical schema tag for shared Sovereign entity profiles. */
export const ENTITY_PROFILE_SCHEMA = 'sovereign.entity-profile.v1';

const MAX_NAME_LEN = 120;
const MAX_PHONE_LEN = 20;

/** Validated payer/employer metadata extracted from an entity profile. */
export interface EntityProfile {
  readonly schemaVersion: typeof ENTITY_PROFILE_SCHEMA;
  readonly legalName: string;
  readonly ein: string;
  readonly address: PostalAddress;
  readonly dbaName?: string;
  readonly phone?: string;
  readonly email?: string;
  readonly payerId?: string;
  readonly irisTcc?: string;
}

function schemaVersionOf(root: Record<string, unknown>): typeof ENTITY_PROFILE_SCHEMA {
  const version = root['schemaVersion'];
  if (version !== ENTITY_PROFILE_SCHEMA) {
    fail('INVALID_INPUT', `Unsupported entity-profile schemaVersion: ${String(version)}`);
  }
  return ENTITY_PROFILE_SCHEMA;
}

function optionalNamed(party: unknown, key: 'dbaName' | 'phone', maxLen: number): string | undefined {
  const raw = optionalProfileString(party, key);
  return raw === undefined ? undefined : assertNonEmptyText(raw, key, maxLen);
}

function buildProfile(schemaVersion: typeof ENTITY_PROFILE_SCHEMA, party: unknown): EntityProfile {
  const dbaName = optionalNamed(party, 'dbaName', MAX_NAME_LEN);
  const phone = optionalNamed(party, 'phone', MAX_PHONE_LEN);
  const email = optionalProfileEmail(optionalProfileString(party, 'email'));
  const payerId = optionalProfileId(optionalProfileString(party, 'payerId') ?? optionalProfileString(party, 'id'));
  const irisTcc = optionalProfileTcc(optionalProfileString(party, 'irisTcc') ?? optionalProfileString(party, 'tcc'));
  return {
    schemaVersion,
    legalName: assertNonEmptyText(requiredProfileString(party, 'legalName'), 'legalName', MAX_NAME_LEN),
    ein: assertPartyTin(requiredProfileString(party, 'ein'), 'EIN'),
    address: readProfileAddress(party),
    ...(dbaName !== undefined ? { dbaName } : {}),
    ...(phone !== undefined ? { phone } : {}),
    ...(email !== undefined ? { email } : {}),
    ...(payerId !== undefined ? { payerId } : {}),
    ...(irisTcc !== undefined ? { irisTcc } : {}),
  };
}

function parseProfile(raw: unknown): EntityProfile {
  walkForbiddenProfileKeys(raw);
  const root = asProfileObject(raw, 'entity-profile');
  return buildProfile(schemaVersionOf(root), nestedProfileParty(root));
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
