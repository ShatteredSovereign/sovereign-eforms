/**
 * Atomic JSON store for sovereign-eforms payers, recipients, forms, and hash-chained audit log.
 */
import { existsSync } from 'node:fs';
import {
  assertInsideRoot,
  assertTaxYear,
  decryptVaultPayload,
  encryptVaultPayload,
  ensureSafeDir,
  fail,
  isVaultEnvelope,
  parseJsonSafe,
  readBoundedUtf8,
  resolveVaultKey,
  writeJsonAtomic,
  TAX_YEAR_2026,
  type TaxYear,
  type VaultKeyOptions,
} from '../core/index.ts';
import { appendAudit } from './audit.ts';
import { migrateStore, storeNeedsMigration, STORE_SCHEMA_VERSION } from './migrate.ts';
import { maskTin } from './tin.ts';
import {
  buildPayerRecord,
  buildRecipientRecord,
  type UpsertPayerInput,
  type UpsertRecipientInput,
} from './store-party.ts';
import type { EformsStore, PayerRecord, RecipientRecord } from './types.ts';

export type { UpsertPayerInput, UpsertRecipientInput };

const STORE_FILENAME = 'store.json';
export const EFORMS_STORE_AAD = 'sovereign-eforms:eforms-store:v1';

function storePath(dataDir: string): string {
  const safeDir = ensureSafeDir(dataDir);
  return assertInsideRoot(safeDir, STORE_FILENAME);
}

/** Create an empty in-memory store for a tax year. */
export function createEmptyStore(taxYear: TaxYear = TAX_YEAR_2026): EformsStore {
  return {
    schemaVersion: STORE_SCHEMA_VERSION,
    settings: { taxYear: assertTaxYear(taxYear) },
    payers: [],
    recipients: [],
    forms: [],
    auditLog: [],
    rollovers: [],
    attachments: [],
  };
}

function parseDecryptedStore(plaintext: string): { store: EformsStore; migrated: boolean } {
  let parsed: unknown;
  try {
    parsed = parseJsonSafe(plaintext);
  } catch {
    fail('STORAGE_CORRUPT', 'Decrypted sovereign-eforms store is not valid JSON.');
  }
  return { store: migrateStore(parsed), migrated: storeNeedsMigration(parsed) };
}


/** Initialize encrypted store.json atomically if absent and return the store. */
export function initStore(
  dataDir: string,
  taxYear: TaxYear = TAX_YEAR_2026,
  options?: VaultKeyOptions,
): EformsStore {
  const path = storePath(dataDir);
  if (existsSync(path)) {
    return loadStore(dataDir, options);
  }
  const store = createEmptyStore(taxYear);
  appendAudit(store, 'STORE_INIT', 'store', `Initialized sovereign-eforms store for tax year ${taxYear}`);
  saveStore(dataDir, store, options);
  return store;
}

/** Load and validate store.json from disk (auto-migrating legacy plaintext to AES-256-GCM). */
export function loadStore(dataDir: string, options?: VaultKeyOptions): EformsStore {
  const path = storePath(dataDir);
  if (!existsSync(path)) {
    fail('NOT_FOUND', `Store not initialized at ${path}. Run "sef init" first.`);
  }
  const parsed = parseJsonSafe(readBoundedUtf8(path));
  if (isVaultEnvelope(parsed)) {
    const key = resolveVaultKey(dataDir, options, 'read');
    const hydrated = parseDecryptedStore(decryptVaultPayload(parsed, key, EFORMS_STORE_AAD));
    if (hydrated.migrated) saveStore(dataDir, hydrated.store, options);
    return hydrated.store;
  }
  const store = migrateStore(parsed);
  saveStore(dataDir, store, options);
  return store;
}

function persistableStore(store: EformsStore): EformsStore {
  const migrated = migrateStore(store);
  store.schemaVersion = migrated.schemaVersion;
  store.rollovers = migrated.rollovers;
  store.attachments = migrated.attachments;
  return migrated;
}

/** Persist store encrypted (AES-256-GCM) and atomically via temp-file + fsync + rename (0600). */
export function saveStore(dataDir: string, store: EformsStore, options?: VaultKeyOptions): void {
  const key = resolveVaultKey(dataDir, options, 'write');
  const envelope = encryptVaultPayload(JSON.stringify(persistableStore(store)), key, EFORMS_STORE_AAD);
  writeJsonAtomic(storePath(dataDir), envelope);
}

/** Explicitly migrates a legacy plaintext store.json to AES-256-GCM encryption at rest. */
export function migrateStoreToEncrypted(
  dataDir: string,
  options?: VaultKeyOptions,
): { readonly migrated: boolean } {
  const path = storePath(dataDir);
  if (!existsSync(path)) return { migrated: false };
  const parsed = parseJsonSafe(readBoundedUtf8(path));
  if (isVaultEnvelope(parsed)) return { migrated: false };
  saveStore(dataDir, migrateStore(parsed), options);
  return { migrated: true };
}

/** Returns a copy of the store with all payer and recipient TINs masked to last-4 only. */
export function redactStoreForDisplay(store: EformsStore): EformsStore {
  return {
    ...store,
    payers: store.payers.map((p) => ({ ...p, tin: maskTin(p.tin, 'EIN') })),
    recipients: store.recipients.map((r) => ({ ...r, tin: maskTin(r.tin, r.tinType) })),
  };
}

function assertNoClientCollision(
  previousClientId: string | undefined,
  nextClientId: string | undefined,
  kind: string,
  id: string,
): void {
  if (previousClientId === undefined) return;
  if (nextClientId === undefined || nextClientId === previousClientId) return;
  fail('INVALID_INPUT', `${kind} ${id} belongs to client ${previousClientId}`);
}

/** Create or update a payer record with masked audit logging. */
export function upsertPayer(store: EformsStore, input: UpsertPayerInput): PayerRecord {
  const idx = store.payers.findIndex((p) => p.id === input.id);
  const previous = idx >= 0 ? store.payers[idx] : undefined;
  assertNoClientCollision(previous?.clientId, input.clientId, 'payer', input.id);
  const rec = buildPayerRecord(input, previous);
  if (idx >= 0) store.payers[idx] = rec;
  else store.payers.push(rec);
  appendAudit(store, 'PAYER_UPSERT', rec.id, `Saved payer ${rec.legalName} (${maskTin(rec.tin, 'EIN')})`);
  return rec;
}

/** Create or update a recipient record with automatic W-9 & IRC §3406 backup withholding flag. */
export function upsertRecipient(store: EformsStore, input: UpsertRecipientInput): RecipientRecord {
  const idx = store.recipients.findIndex((r) => r.id === input.id);
  const previous = idx >= 0 ? store.recipients[idx] : undefined;
  assertNoClientCollision(previous?.clientId, input.clientId, 'recipient', input.id);
  const rec = buildRecipientRecord(input, previous);
  if (idx >= 0) store.recipients[idx] = rec;
  else store.recipients.push(rec);
  appendAudit(store, 'RECIPIENT_UPSERT', rec.id, `Saved recipient ${rec.legalName} (${maskTin(rec.tin, rec.tinType)}, W-9: ${rec.w9Status})`);
  return rec;
}
