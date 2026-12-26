/**
 * Atomic JSON store for sovereign-eforms payers, recipients, forms, and hash-chained audit log.
 */
import { existsSync } from 'node:fs';
import {
  assertInsideRoot,
  assertNonEmptyText,
  assertSafeId,
  assertStateCode,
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
import { maskTin, normalizeTinDigits, requiresBackupWithholding, validateTin } from './tin.ts';
import type { EformsStore, PayerRecord, PostalAddress, RecipientRecord, TinType, W9Status } from './types.ts';

const STORE_FILENAME = 'store.json';
export const EFORMS_STORE_AAD = 'sovereign-eforms:eforms-store:v1';
const MAX_STREET_LEN = 120;
const MAX_CITY_LEN = 60;
const MAX_ZIP_LEN = 12;
const MAX_NAME_LEN = 120;
const MAX_PHONE_LEN = 20;
const MAX_TCC_LEN = 10;
const MAX_BSO_LEN = 20;
const MAX_STATE_ID_LEN = 30;
const MAX_ACCOUNT_LEN = 30;

function storePath(dataDir: string): string {
  const safeDir = ensureSafeDir(dataDir);
  return assertInsideRoot(safeDir, STORE_FILENAME);
}

/** Create an empty in-memory store for a tax year. */
export function createEmptyStore(taxYear: TaxYear = TAX_YEAR_2026): EformsStore {
  return {
    schemaVersion: 1,
    settings: { taxYear: assertTaxYear(taxYear) },
    payers: [],
    recipients: [],
    forms: [],
    auditLog: [],
  };
}

function isStoreShape(value: unknown): value is EformsStore {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as { schemaVersion?: unknown }).schemaVersion === 1
  );
}

function parseDecryptedStore(plaintext: string): EformsStore {
  let parsed: unknown;
  try {
    parsed = parseJsonSafe(plaintext);
  } catch {
    fail('STORAGE_CORRUPT', 'Decrypted sovereign-eforms store is not valid JSON.');
  }
  if (!isStoreShape(parsed)) {
    fail('STORAGE_CORRUPT', 'Invalid or unsupported sovereign-eforms store schema');
  }
  return parsed;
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
    return parseDecryptedStore(decryptVaultPayload(parsed, key, EFORMS_STORE_AAD));
  }
  if (isStoreShape(parsed)) {
    saveStore(dataDir, parsed, options);
    return parsed;
  }
  fail('STORAGE_CORRUPT', 'Invalid or unsupported sovereign-eforms store schema');
}

/** Persist store encrypted (AES-256-GCM) and atomically via temp-file + fsync + rename (0600). */
export function saveStore(dataDir: string, store: EformsStore, options?: VaultKeyOptions): void {
  const key = resolveVaultKey(dataDir, options, 'write');
  const envelope = encryptVaultPayload(JSON.stringify(store), key, EFORMS_STORE_AAD);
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
  if (!isStoreShape(parsed)) {
    fail('STORAGE_CORRUPT', 'Invalid or unsupported sovereign-eforms store schema');
  }
  saveStore(dataDir, parsed, options);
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

function sanitizeAddress(address: PostalAddress): PostalAddress {
  return {
    street: assertNonEmptyText(address.street, 'address.street', MAX_STREET_LEN),
    city: assertNonEmptyText(address.city, 'address.city', MAX_CITY_LEN),
    state: assertStateCode(address.state, 'address.state'),
    zip: assertNonEmptyText(address.zip, 'address.zip', MAX_ZIP_LEN),
  };
}

/** Input to create or update a payer. */
export interface UpsertPayerInput {
  readonly id: string;
  readonly legalName: string;
  readonly tin: string;
  readonly address: PostalAddress;
  readonly phone?: string;
  readonly irisTcc?: string;
  readonly bsoUserId?: string;
  readonly stateEmployerId?: string;
  readonly cfsfEnabled?: boolean;
}

/** Create or update a payer record with masked audit logging. */
export function upsertPayer(store: EformsStore, input: UpsertPayerInput): PayerRecord {
  const id = assertSafeId(input.id, 'payer.id');
  const legalName = assertNonEmptyText(input.legalName, 'payer.legalName', MAX_NAME_LEN);
  const tinDigits = normalizeTinDigits(input.tin);
  const rec: PayerRecord = {
    id,
    legalName,
    tin: tinDigits,
    tinType: 'EIN',
    address: sanitizeAddress(input.address),
    ...(input.phone !== undefined ? { phone: assertNonEmptyText(input.phone, 'phone', MAX_PHONE_LEN) } : {}),
    ...(input.irisTcc !== undefined ? { irisTcc: assertNonEmptyText(input.irisTcc, 'irisTcc', MAX_TCC_LEN).toUpperCase() } : {}),
    ...(input.bsoUserId !== undefined ? { bsoUserId: assertNonEmptyText(input.bsoUserId, 'bsoUserId', MAX_BSO_LEN) } : {}),
    ...(input.stateEmployerId !== undefined ? { stateEmployerId: assertNonEmptyText(input.stateEmployerId, 'stateEmployerId', MAX_STATE_ID_LEN) } : {}),
    cfsfEnabled: input.cfsfEnabled ?? true,
  };
  const idx = store.payers.findIndex((p) => p.id === id);
  if (idx >= 0) store.payers[idx] = rec;
  else store.payers.push(rec);
  appendAudit(store, 'PAYER_UPSERT', id, `Saved payer ${legalName} (${maskTin(tinDigits, 'EIN')})`);
  return rec;
}

/** Input to create or update a recipient / payee / employee. */
export interface UpsertRecipientInput {
  readonly id: string;
  readonly legalName: string;
  readonly tin: string;
  readonly tinType: TinType;
  readonly address: PostalAddress;
  readonly w9Status: W9Status;
  readonly accountNumber?: string;
}

/** Create or update a recipient record with automatic W-9 & IRC §3406 backup withholding flag. */
export function upsertRecipient(store: EformsStore, input: UpsertRecipientInput): RecipientRecord {
  const id = assertSafeId(input.id, 'recipient.id');
  const legalName = assertNonEmptyText(input.legalName, 'recipient.legalName', MAX_NAME_LEN);
  const tinDigits = normalizeTinDigits(input.tin);
  const check = validateTin(tinDigits, input.tinType);
  const rec: RecipientRecord = {
    id,
    legalName,
    tin: tinDigits,
    tinType: input.tinType,
    address: sanitizeAddress(input.address),
    w9Status: input.w9Status,
    backupWithholdingRequired: requiresBackupWithholding(input.w9Status, check.valid),
    ...(input.accountNumber !== undefined ? { accountNumber: assertNonEmptyText(input.accountNumber, 'accountNumber', MAX_ACCOUNT_LEN) } : {}),
  };
  const idx = store.recipients.findIndex((r) => r.id === id);
  if (idx >= 0) store.recipients[idx] = rec;
  else store.recipients.push(rec);
  appendAudit(store, 'RECIPIENT_UPSERT', id, `Saved recipient ${legalName} (${maskTin(tinDigits, input.tinType)}, W-9: ${input.w9Status})`);
  return rec;
}
