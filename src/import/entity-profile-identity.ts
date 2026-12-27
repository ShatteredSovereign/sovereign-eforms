/**
 * Identity field parsers for sovereign.entity-profile.v1: schema, names, EIN, entityType.
 */
import { fail, stripBidiAndControl } from '../core/index.ts';
import { assertPartyTin } from '../domain/identity.ts';
import { formatTin } from '../domain/tin.ts';
import { maskProfileEin } from './entity-profile-read.ts';
import { asProfileObject, optionalAliasedString, optionalProfileString } from './entity-profile-shape.ts';

/** Canonical schema tag for shared Sovereign entity profiles. */
export const ENTITY_PROFILE_SCHEMA = 'sovereign.entity-profile.v1';

const MAX_NAME_LEN = 200;
const EIN_FORMAT = /^(?:\d{9}|\d{2}-\d{7})$/;
const CANONICAL_TYPES: ReadonlySet<string> = new Set([
  'sole_prop', 'smllc', 'partnership', 's_corp', 'c_corp', 'llc_multi', 'nonprofit', 'trust', 'individual',
]);
const TYPE_ALIASES: Readonly<Record<string, string>> = {
  smllc: 'smllc', llc: 'smllc', llc_single: 'smllc', single_member_llc: 'smllc',
  single_member: 'smllc', disregarded_entity: 'smllc',
  llc_multi: 'llc_multi', multi_member_llc: 'llc_multi', llc_partnership: 'llc_multi',
  s_corp: 's_corp', scorp: 's_corp', s_corporation: 's_corp',
  c_corp: 'c_corp', ccorp: 'c_corp', c_corporation: 'c_corp', corporation: 'c_corp',
  sole_prop: 'sole_prop', sole_proprietor: 'sole_prop', sole_proprietorship: 'sole_prop',
  partnership: 'partnership', nonprofit: 'nonprofit', trust: 'trust', individual: 'individual',
};

/** Canonical entityType tokens accepted on sovereign.entity-profile.v1. */
export type EntityProfileEntityType =
  | 'sole_prop' | 'smllc' | 'partnership' | 's_corp' | 'c_corp' | 'llc_multi'
  | 'nonprofit' | 'trust' | 'individual' | 'estate';

function schemaToken(raw: Record<string, unknown>, key: 'schema' | 'schemaVersion'): string | undefined {
  const value = raw[key];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') fail('INVALID_INPUT', `${key} must be a string`);
  return value;
}

/** Resolve schemaVersion, accepting `schema` as a read alias. */
export function readProfileSchema(raw: unknown): typeof ENTITY_PROFILE_SCHEMA {
  const root = asProfileObject(raw, 'entity-profile');
  const schema = schemaToken(root, 'schema');
  const schemaVersion = schemaToken(root, 'schemaVersion');
  if (schema !== undefined && schemaVersion !== undefined && schema !== schemaVersion) {
    fail('INVALID_INPUT', 'schema and schemaVersion must match');
  }
  const value = schemaVersion ?? schema;
  if (value !== ENTITY_PROFILE_SCHEMA) {
    fail('INVALID_INPUT', `Unsupported entity-profile schemaVersion: ${String(value)}`);
  }
  return ENTITY_PROFILE_SCHEMA;
}

function boundedName(raw: string, key: string): string {
  const cleaned = stripBidiAndControl(raw);
  if (cleaned.length === 0 || cleaned.length > MAX_NAME_LEN) {
    fail('INVALID_INPUT', `${key} must be 1..${MAX_NAME_LEN} characters`);
  }
  return cleaned;
}

/** Read required legalName, accepting entityName as a read alias. */
export function readLegalName(party: unknown, root: unknown): string {
  const name = optionalAliasedString(party, ['legalName', 'entityName'])
    ?? optionalAliasedString(root, ['legalName', 'entityName']);
  if (name === undefined) fail('INVALID_INPUT', 'Missing required entity-profile field: legalName');
  return boundedName(name, 'legalName');
}

/** Read optional dbaName, accepting dba as a read alias. */
export function readDbaName(party: unknown, root: unknown): string | undefined {
  const name = optionalAliasedString(party, ['dbaName', 'dba']) ?? optionalAliasedString(root, ['dbaName', 'dba']);
  return name === undefined ? undefined : boundedName(name, 'dbaName');
}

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

/** Read optional ein/tin from party or root; both present and different fail closed. */
export function readProfileEin(party: unknown, root: unknown): string | undefined {
  const partyEin = optionalEinField(party, 'ein') ?? optionalEinField(party, 'tin');
  const rootEin = optionalEinField(root, 'ein') ?? optionalEinField(root, 'tin');
  if (partyEin !== undefined && rootEin !== undefined && partyEin !== rootEin) {
    fail('TIN_INVALID', 'ein and tin must match');
  }
  return partyEin ?? rootEin;
}

function normalizeTypeToken(raw: string): string {
  return stripBidiAndControl(raw).toLowerCase().replaceAll(/[-\s]+/g, '_');
}

/** Normalize entityType in memory; estate is a passthrough; unknown values fail closed. */
export function readEntityType(party: unknown, root: unknown): {
  readonly entityType?: EntityProfileEntityType;
  readonly entityTypeRaw?: string;
} {
  const raw = optionalProfileString(party, 'entityType') ?? optionalProfileString(root, 'entityType');
  if (raw === undefined) return {};
  const token = normalizeTypeToken(raw);
  if (token === 'estate') return { entityType: 'estate', entityTypeRaw: raw };
  const mapped = TYPE_ALIASES[token];
  if (mapped === undefined || !CANONICAL_TYPES.has(mapped)) {
    fail('INVALID_INPUT', `Unknown entityType: ${raw}`);
  }
  return { entityType: mapped as EntityProfileEntityType, entityTypeRaw: raw };
}

/** Read optional companyId / clientId strings from party or root. */
export function readOptionalId(party: unknown, root: unknown, key: 'companyId' | 'clientId'): string | undefined {
  return optionalProfileString(party, key) ?? optionalProfileString(root, key);
}

/** Require the root document to be a JSON object. */
export function requireProfileRoot(raw: unknown): Record<string, unknown> {
  return asProfileObject(raw, 'entity-profile');
}
