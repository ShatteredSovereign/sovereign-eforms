/**
 * Additive writer and display masker for sovereign.entity-profile.v1 documents.
 * Round-trip writes preserve unknown keys and original field spellings.
 */
import { lstatSync } from 'node:fs';
import { fail, writeJsonAtomic } from '../core/index.ts';
import { ENTITY_PROFILE_SCHEMA } from './entity-profile-identity.ts';
import {
  ENTITY_PROFILE_MAX_BYTES,
  maskProfileAccount,
  maskProfileEin,
} from './entity-profile-read.ts';
import { asProfileObject, cloneProfileJson } from './entity-profile-shape.ts';
import { validateEntityProfile, type EntityProfile } from './entity-profile-validate.ts';

const TIN_KEYS: ReadonlySet<string> = new Set(['ein', 'tin']);
const ACCOUNT_KEYS: ReadonlySet<string> = new Set(['accountNumber', 'registrationId']);
const ACCOUNT_MAPS: ReadonlySet<string> = new Set(['stateTaxIds', 'payrollAccountIds']);
const FORBIDDEN_KEYS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);

function asPatch(raw: unknown): Record<string, unknown> {
  if (raw === undefined) return {};
  return asProfileObject(raw, 'entity-profile patch');
}

function assignSafe(out: Record<string, unknown>, key: string, value: unknown): void {
  if (FORBIDDEN_KEYS.has(key)) return;
  out[key] = value;
}

function rejectWriteTarget(filePath: string): void {
  try {
    const lst = lstatSync(filePath);
    if (lst.isSymbolicLink()) fail('FS_SECURITY', 'Refusing to write a symlinked entity-profile path');
    if (!lst.isFile()) fail('FS_SECURITY', 'Entity-profile path must be a regular file');
  } catch (err) {
    if (err instanceof Error && 'code' in err && (err as NodeJS.ErrnoException).code === 'ENOENT') return;
    throw err;
  }
}

/** Serialize a profile for disk, preserving unknown keys and original spellings. */
export function serializeEntityProfile(
  profile: EntityProfile,
  patch: unknown = {},
): Record<string, unknown> {
  const base = cloneProfileJson(profile.source) as Record<string, unknown>;
  const doc = { ...base, ...asPatch(patch), schemaVersion: ENTITY_PROFILE_SCHEMA };
  validateEntityProfile(doc);
  return doc;
}

function maskMap(value: unknown): unknown {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return value;
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    assignSafe(out, key, typeof item === 'string' ? maskProfileAccount(item) : item);
  }
  return out;
}

function maskLeaf(key: string, value: unknown): unknown {
  if (TIN_KEYS.has(key) && typeof value === 'string') return maskProfileEin(value);
  if (ACCOUNT_KEYS.has(key) && typeof value === 'string') return maskProfileAccount(value);
  if (ACCOUNT_MAPS.has(key)) return maskMap(value);
  return maskProfileValue(value);
}

/** Recursively mask EIN/TIN and state/payroll account numbers for display outputs. */
export function maskProfileValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((item) => maskProfileValue(item));
  if (typeof value !== 'object' || value === null) return value;
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    assignSafe(out, key, maskLeaf(key, item));
  }
  return out;
}

/** Atomically write a validated entity-profile document, preserving additive keys. */
export function writeEntityProfileFile(
  filePath: string,
  profile: EntityProfile,
  patch: unknown = {},
): Record<string, unknown> {
  rejectWriteTarget(filePath);
  const doc = serializeEntityProfile(profile, patch);
  const encoded = `${JSON.stringify(doc, null, 2)}\n`;
  if (Buffer.byteLength(encoded, 'utf8') > ENTITY_PROFILE_MAX_BYTES) {
    fail('FS_SECURITY', `Entity-profile file exceeds max size (${Buffer.byteLength(encoded, 'utf8')} > ${ENTITY_PROFILE_MAX_BYTES})`);
  }
  writeJsonAtomic(filePath, doc);
  return doc;
}
