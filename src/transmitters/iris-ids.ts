/**
 * Deterministic IRIS identifiers: UTID, Receipt ID, UniqueRecordId (Pub 5718 §2.2).
 * UTIDs are derived from a SHA-256 seed so repeated exports are byte-identical (FM-018).
 */
import { createHash } from 'node:crypto';
import { fail } from '../core/index.ts';
import {
  RECEIPT_ID_PATTERN,
  TCC_PATTERN,
  UNIQUE_RECORD_ID_PATTERN,
  UNIQUE_SUBMISSION_ID_PATTERN,
  UTID_PATTERN,
} from './iris-schema.ts';

const UUID_HEX_LEN = 32;

/** Validate a 5-character IRIS TCC. */
export function assertTcc(raw: string): string {
  const tcc = raw.trim().toUpperCase();
  if (!TCC_PATTERN.test(tcc)) {
    fail('INVALID_INPUT', 'TransmitterControlCd must be 5 alphanumeric characters');
  }
  return tcc;
}

/** Validate an IRS IRIS Receipt ID. */
export function assertReceiptId(raw: string): string {
  if (!RECEIPT_ID_PATTERN.test(raw)) {
    fail('INVALID_INPUT', 'OriginalReceiptId must match Year-11digits-9alphanumeric');
  }
  return raw;
}

/** Validate UniqueRecordId (ReceiptId|SID|RID). */
export function assertUniqueRecordId(raw: string): string {
  if (!UNIQUE_RECORD_ID_PATTERN.test(raw)) {
    fail('INVALID_INPUT', 'UniqueRecordId must match ReceiptId|SubmissionId|RecordId');
  }
  return raw;
}

/** Validate OriginalUniqueSubmissionId (ReceiptId|SID). */
export function assertUniqueSubmissionId(raw: string): string {
  if (!UNIQUE_SUBMISSION_ID_PATTERN.test(raw)) {
    fail('INVALID_INPUT', 'OriginalUniqueSubmissionId must match ReceiptId|SubmissionId');
  }
  return raw;
}

function uuidFromSeed(seed: string): string {
  const hex = createHash('sha256').update(seed, 'utf8').digest('hex').slice(0, UUID_HEX_LEN);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

/** Build a deterministic A2A UniqueTransmissionId for the given TCC and seed. */
export function buildUniqueTransmissionId(tcc: string, seed: string): string {
  const safeTcc = assertTcc(tcc);
  const utid = `${uuidFromSeed(seed)}:IRIS:${safeTcc}::A`;
  if (!UTID_PATTERN.test(utid)) {
    fail('INVARIANT_VIOLATION', 'Generated UniqueTransmissionId failed schema pattern');
  }
  return utid;
}

/** True when UniqueTransmissionId matches the IRIS A2A pattern and embedded TCC. */
export function utidMatchesTcc(utid: string, tcc: string): boolean {
  if (!UTID_PATTERN.test(utid)) return false;
  return utid.includes(`:IRIS:${tcc.toUpperCase()}::A`);
}
