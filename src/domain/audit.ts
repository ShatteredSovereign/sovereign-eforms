/**
 * Tamper-evident SHA-256 hash-chained audit log with automatic TIN scrubbing.
 */
import { createHash } from 'node:crypto';
import { sanitizeLogText } from './tin.ts';
import type { AuditEntry, EformsStore } from './types.ts';

const GENESIS_HASH = '0'.repeat(64);

function computeEntryHash(entry: Omit<AuditEntry, 'hash'>): string {
  const canonical = JSON.stringify([
    entry.seq,
    entry.timestamp,
    entry.action,
    entry.entityId,
    entry.summary,
    entry.prevHash,
  ]);
  return createHash('sha256').update(canonical).digest('hex');
}

/** Append a sanitized, hash-chained entry to the store audit log. */
export function appendAudit(
  store: EformsStore,
  action: string,
  entityId: string,
  summary: string,
): AuditEntry {
  const prev = store.auditLog.at(-1);
  const base: Omit<AuditEntry, 'hash'> = {
    seq: store.auditLog.length + 1,
    timestamp: new Date().toISOString(),
    action: sanitizeLogText(action),
    entityId: sanitizeLogText(entityId),
    summary: sanitizeLogText(summary),
    prevHash: prev?.hash ?? GENESIS_HASH,
  };
  const entry: AuditEntry = { ...base, hash: computeEntryHash(base) };
  store.auditLog.push(entry);
  return entry;
}

/** Verify integrity of every link in the hash-chained audit log. */
export function verifyAuditChain(store: EformsStore): boolean {
  let expectedPrev = GENESIS_HASH;
  for (let i = 0; i < store.auditLog.length; i++) {
    const entry = store.auditLog[i];
    if (entry === undefined) return false;
    if (entry.seq !== i + 1 || entry.prevHash !== expectedPrev) return false;
    const expectedHash = computeEntryHash({
      seq: entry.seq,
      timestamp: entry.timestamp,
      action: entry.action,
      entityId: entry.entityId,
      summary: entry.summary,
      prevHash: entry.prevHash,
    });
    if (entry.hash !== expectedHash) return false;
    expectedPrev = entry.hash;
  }
  return true;
}
