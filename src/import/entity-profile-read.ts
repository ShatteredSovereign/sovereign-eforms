/**
 * Fail-closed reader for sovereign.entity-profile.v1 files.
 * Rejects symlinks, non-regular files, and payloads over 64 KiB before parse.
 * EIN/TIN values in read errors are always masked to last-4.
 */
import { closeSync, constants as fsConstants, fstatSync, lstatSync, openSync, readFileSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { EformsError, fail, parseJsonSafe } from '../core/index.ts';
import { maskTin, sanitizeLogText } from '../domain/tin.ts';

/** Maximum accepted entity-profile.json size in bytes (64 KiB). */
export const ENTITY_PROFILE_MAX_BYTES = 64 * 1024;

const RAW_NINE = /\b\d{9}\b/g;
const RAW_EIN = /\b\d{2}-\d{7}\b/g;
const RAW_SSN = /\b\d{3}-\d{2}-\d{4}\b/g;
const HAS_RAW_TIN = /(?:\b\d{3}-\d{2}-\d{4}\b|\b\d{2}-\d{7}\b|\b\d{9}\b)/;
const LAST4 = 4;

/** Mask hyphenated and 9-digit TIN patterns to last-4 display form. */
export function maskProfileText(raw: string): string {
  const hyphenMasked = sanitizeLogText(raw)
    .replace(RAW_EIN, (match) => maskTin(match, 'EIN'))
    .replace(RAW_SSN, (match) => maskTin(match, 'SSN'));
  return hyphenMasked.replace(RAW_NINE, (match) => maskTin(match, 'EIN'));
}

/** Mask a profile EIN for CLI, UI, and audit summaries. */
export function maskProfileEin(raw: string): string {
  return maskTin(raw, 'EIN');
}

/** Mask a state or payroll account number as `****XXXX`. */
export function maskProfileAccount(raw: string): string {
  const cleaned = raw.replaceAll(/\s+/g, '');
  if (cleaned.length < LAST4) return '****';
  return `****${cleaned.slice(-LAST4)}`;
}

/** Mask text and replace any residual raw TIN with a generic failure string. */
export function maskedProfileMessage(raw: string): string {
  const masked = maskProfileText(raw);
  return HAS_RAW_TIN.test(masked) ? 'Invalid entity-profile' : masked;
}

function rejectUnsafeStat(path: string): void {
  const lst = lstatSync(path);
  if (lst.isSymbolicLink()) fail('FS_SECURITY', 'Refusing to read a symlinked entity-profile path');
  if (!lst.isFile()) fail('FS_SECURITY', 'Entity-profile path must be a regular file');
  if (lst.size > ENTITY_PROFILE_MAX_BYTES) {
    fail('FS_SECURITY', `Entity-profile file exceeds max size (${lst.size} > ${ENTITY_PROFILE_MAX_BYTES})`);
  }
}

function assertRealpathStable(path: string): string {
  const resolved = resolve(path);
  const real = realpathSync(resolved);
  const realStat = lstatSync(real);
  if (realStat.isSymbolicLink() || !realStat.isFile()) {
    fail('FS_SECURITY', 'Refusing entity-profile path whose realpath is not a regular file');
  }
  return real;
}

function readOpenedFile(realPath: string): string {
  const noFollow = typeof fsConstants.O_NOFOLLOW === 'number' ? fsConstants.O_NOFOLLOW : 0;
  const fd = openSync(realPath, fsConstants.O_RDONLY | noFollow);
  try {
    const st = fstatSync(fd);
    if (!st.isFile()) fail('FS_SECURITY', 'Refusing non-regular entity-profile file');
    if (st.size > ENTITY_PROFILE_MAX_BYTES) {
      fail('FS_SECURITY', `Entity-profile file exceeds max size (${st.size} > ${ENTITY_PROFILE_MAX_BYTES})`);
    }
    return readFileSync(fd, 'utf8');
  } finally {
    closeSync(fd);
  }
}

function rethrowMasked(err: unknown): never {
  if (err instanceof EformsError) fail(err.code, maskedProfileMessage(err.message));
  const message = err instanceof Error ? maskedProfileMessage(err.message) : 'Unable to read entity-profile file';
  fail('FS_SECURITY', message);
}

/** Read entity-profile.json with symlink, realpath, and size checks. */
export function readEntityProfileFile(filePath: string): unknown {
  try {
    rejectUnsafeStat(filePath);
    const real = assertRealpathStable(filePath);
    return parseJsonSafe(readOpenedFile(real));
  } catch (err) {
    rethrowMasked(err);
  }
}
