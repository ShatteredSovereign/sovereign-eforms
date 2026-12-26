/**
 * Canonical path resolution and S7-09 containment checks for sovereign-eforms vault keys.
 */
import { realpathSync } from 'node:fs';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { platform as runtimePlatform } from 'node:process';
import { fail } from './errors.ts';

function realpathOrNull(path: string): string | null {
  try {
    return realpathSync(path);
  } catch (err) {
    if (err instanceof Error && 'code' in err && err.code === 'ENOENT') return null;
    throw err;
  }
}

/** Canonical path of a possibly non-existent target: realpath of the nearest existing ancestor plus the remainder. */
export function canonicalProspectivePath(target: string): string {
  const missing: string[] = [];
  let current = resolve(target);
  let real = realpathOrNull(current);
  while (real === null) {
    const parent = dirname(current);
    if (parent === current) return resolve(target);
    missing.unshift(basename(current));
    current = parent;
    real = realpathOrNull(current);
  }
  return join(real, ...missing);
}

function comparable(path: string): string {
  return runtimePlatform === 'win32' ? path.toLowerCase() : path;
}

/** True when candidate is equal to or nested inside root (both canonical). */
export function isInsideOrEqual(candidate: string, root: string): boolean {
  const c = comparable(candidate);
  const r = comparable(root);
  const prefix = r.endsWith(sep) ? r : r + sep;
  return c === r || c.startsWith(prefix);
}


/** Fails closed when candidate resolves inside or equal to the data directory (S7-09). */
export function assertOutsideDataDir(candidate: string, safeDataDir: string, label: string): void {
  if (isInsideOrEqual(canonicalProspectivePath(candidate), canonicalProspectivePath(safeDataDir))) {
    fail('VAULT_KEY_LOCATION', `S7-09: ${label} must be outside the data directory.`);
  }
}
