/**
 * Local first-launch What's New state. Never phones home and refuses vault directories.
 */
import { readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { writeJsonAtomic } from '../core/index.ts';
import { compareSemver, normalizeVersion } from './changelog-parse.ts';

const MAX_STATE_BYTES = 4096;
const VAULT_SEGMENTS: ReadonlySet<string> = new Set([
  'vault', 'vaults', '.vault', 'sovereign-vault', '.sovereign-vault',
]);

/** Resolve the default local state path. Override with SOVEREIGN_WHATS_NEW_STATE. */
export function resolveWhatsNewStatePath(
  env: Readonly<Record<string, string | undefined>>,
  home: string = homedir(),
): string {
  const override = env['SOVEREIGN_WHATS_NEW_STATE']?.trim();
  if (override !== undefined && override !== '') return override;
  const xdg = env['XDG_CONFIG_HOME']?.trim();
  const base = xdg !== undefined && xdg !== '' ? xdg : join(home, '.config');
  return join(base, 'sovereign-eforms', 'whats-new.json');
}

/** True when any path segment is a sensitive vault directory name. */
export function isVaultStatePath(statePath: string): boolean {
  return resolve(statePath).split(/[\\/]/).some((segment) => VAULT_SEGMENTS.has(segment.toLowerCase()));
}

/** Read the last seen version. Missing, malformed, or vault paths return null. */
export function readLastSeenVersion(statePath: unknown): string | null {
  const resolved = safeStatePath(statePath);
  if (resolved === null) return null;
  const raw = readStateFile(resolved);
  if (raw === null) return null;
  return parseLastSeenVersion(raw);
}

/** Persist version as seen. Returns false when the path is unsafe or the write fails. */
export function markVersionSeen(statePath: unknown, version: unknown): boolean {
  const resolved = safeStatePath(statePath);
  const normalized = normalizeVersion(version);
  if (resolved === null || normalized === null) return false;
  return writeStateFile(resolved, normalized);
}

/** True on first launch and after an upgrade. */
export function shouldShowWhatsNew(statePath: unknown, currentVersion: unknown): boolean {
  const current = normalizeVersion(currentVersion);
  if (current === null) return false;
  const lastSeen = readLastSeenVersion(statePath);
  if (lastSeen === null) return true;
  return compareSemver(current, lastSeen) > 0;
}

function safeStatePath(statePath: unknown): string | null {
  if (typeof statePath !== 'string' || statePath.trim() === '' || statePath.includes('\0')) return null;
  const resolved = resolve(statePath);
  return isVaultStatePath(resolved) ? null : resolved;
}

function readStateFile(resolved: string): string | null {
  try {
    const stat = statSync(resolved);
    if (!stat.isFile() || stat.size > MAX_STATE_BYTES) return null;
    return readFileSync(resolved, 'utf8');
  } catch {
    // intentional-fallback: missing or unreadable state is treated as unseen.
    return null;
  }
}

function parseLastSeenVersion(raw: string): string | null {
  try {
    const parsed = JSON.parse(raw) as { lastSeenVersion?: unknown };
    return normalizeVersion(parsed.lastSeenVersion);
  } catch {
    // intentional-fallback: malformed state is treated as unseen.
    return null;
  }
}

function writeStateFile(resolved: string, version: string): boolean {
  try {
    writeJsonAtomic(resolved, { lastSeenVersion: version });
    return true;
  } catch {
    // intentional-fallback: a failed local write leaves the previous state intact.
    return false;
  }
}
