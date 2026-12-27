/**
 * Fail-closed recursive integrity verifier for sovereign.eforms.client-archive.v1.
 */
import { createHash } from 'node:crypto';
import { fail } from '../core/index.ts';
import { containsRawArchiveSecret, isSensitiveArchiveKey } from './archive-mask.ts';

const ARCHIVE_CONTRACT = 'sovereign.eforms.client-archive.v1';
const SHA256_HEX = /^[0-9a-f]{64}$/;

/** Successful archive verification result. */
export interface ClientArchiveVerification {
  readonly ok: true;
  readonly clientId: string;
  readonly sha256: string;
}

function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    fail('INVALID_INPUT', 'Client archive must be a JSON object.');
  }
  return value as Record<string, unknown>;
}

function looksMasked(value: string): boolean {
  return value.includes('*');
}

function assertMaskedSensitive(key: string, value: unknown): void {
  if (!isSensitiveArchiveKey(key)) return;
  if (typeof value === 'number') {
    fail('INVALID_INPUT', 'Client archive contains an unmasked sensitive value.');
  }
  if (typeof value !== 'string') return;
  if (looksMasked(value) && !containsRawArchiveSecret(value)) return;
  fail('INVALID_INPUT', 'Client archive contains an unmasked sensitive value.');
}

function walkArchive(value: unknown, key: string | undefined): void {
  if (typeof value === 'string' || typeof value === 'number') {
    assertSafeArchiveLeaf(value, key);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) walkArchive(item, key);
    return;
  }
  walkArchiveObject(value);
}

function assertSafeArchiveLeaf(value: string | number, key: string | undefined): void {
  if (key !== undefined) assertMaskedSensitive(key, value);
  if (typeof value !== 'string') return;
  if (!containsRawArchiveSecret(value)) return;
  if (key !== undefined && SHA256_HEX.test(value)) return;
  fail('INVALID_INPUT', 'Client archive contains an unmasked SSN, EIN, TIN, or bank number.');
}

function walkArchiveObject(value: unknown): void {
  if (typeof value !== 'object' || value === null) return;
  for (const [childKey, child] of Object.entries(value as Record<string, unknown>)) {
    walkArchive(child, childKey);
  }
}

function requireContract(rec: Record<string, unknown>): string {
  if (rec['contract'] !== ARCHIVE_CONTRACT) fail('INVALID_INPUT', 'Client archive contract mismatch.');
  if (typeof rec['clientId'] !== 'string' || rec['clientId'].length === 0) {
    fail('INVALID_INPUT', 'Client archive clientId is required.');
  }
  return rec['clientId'];
}

function verifyBodyHash(rec: Record<string, unknown>): string {
  const claimed = rec['sha256'];
  if (typeof claimed !== 'string' || !SHA256_HEX.test(claimed)) {
    fail('INVALID_INPUT', 'Client archive sha256 is missing or malformed.');
  }
  const body = { ...rec };
  delete body['sha256'];
  const actual = createHash('sha256').update(JSON.stringify(body)).digest('hex');
  if (actual !== claimed) fail('INVALID_INPUT', 'Client archive checksum mismatch.');
  return claimed;
}

/** Verify schema, recursive masking, and the manifest SHA-256. Fails closed. */
export function verifyClientEformsArchive(raw: unknown): ClientArchiveVerification {
  const rec = asRecord(raw);
  const clientId = requireContract(rec);
  walkArchive(rec, undefined);
  const sha256 = verifyBodyHash(rec);
  return { ok: true, clientId, sha256 };
}
