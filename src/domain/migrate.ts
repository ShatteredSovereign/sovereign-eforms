/**
 * Additive store schema migration: v1 -> v2, preserving prior-year forms and
 * unknown FilingRecord.payload keys across annual IRS form-box updates.
 */
import { fail } from '../core/index.ts';
import type { ClientAttachmentRef, ClientYearRolloverRecord, EformsStore } from './types.ts';

/** Current persisted store schema version. */
export const STORE_SCHEMA_VERSION = 2 as const;

function asStoreObject(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    fail('STORAGE_CORRUPT', 'Invalid or unsupported sovereign-eforms store schema');
  }
  return value as Record<string, unknown>;
}

function requireArray(value: unknown, label: string): unknown[] {
  if (!Array.isArray(value)) {
    fail('STORAGE_CORRUPT', `Store ${label} must be an array`);
  }
  return value;
}

function optionalArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function requireSettings(value: unknown): EformsStore['settings'] {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    fail('STORAGE_CORRUPT', 'Store settings are missing or invalid');
  }
  return value as EformsStore['settings'];
}

function schemaVersionOf(obj: Record<string, unknown>): 1 | 2 {
  const version = obj['schemaVersion'];
  if (version === 1 || version === 2) return version;
  fail('STORAGE_CORRUPT', 'Invalid or unsupported sovereign-eforms store schema');
}

/** True when a parsed store still needs additive v2 fields persisted. */
export function storeNeedsMigration(raw: unknown): boolean {
  if (typeof raw !== 'object' || raw === null) return true;
  const obj = raw as { schemaVersion?: unknown; rollovers?: unknown; attachments?: unknown };
  return obj.schemaVersion !== 2 || !Array.isArray(obj.rollovers) || !Array.isArray(obj.attachments);
}

/**
 * Losslessly migrate a parsed v1 or v2 store to schemaVersion 2.
 * Prior-year forms and unknown payload keys are copied by reference and never dropped.
 */
export function migrateStore(raw: unknown): EformsStore {
  const obj = asStoreObject(raw);
  schemaVersionOf(obj);
  const forms = requireArray(obj['forms'], 'forms');
  const migrated = {
    ...obj,
    schemaVersion: STORE_SCHEMA_VERSION,
    settings: requireSettings(obj['settings']),
    payers: requireArray(obj['payers'], 'payers') as EformsStore['payers'],
    recipients: requireArray(obj['recipients'], 'recipients') as EformsStore['recipients'],
    forms: forms as EformsStore['forms'],
    auditLog: requireArray(obj['auditLog'], 'auditLog') as EformsStore['auditLog'],
    rollovers: optionalArray(obj['rollovers']) as ClientYearRolloverRecord[],
    attachments: optionalArray(obj['attachments']) as ClientAttachmentRef[],
  };
  return migrated;
}
