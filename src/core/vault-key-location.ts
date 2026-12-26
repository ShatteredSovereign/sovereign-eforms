/**
 * S7-09 key separation for sovereign-eforms: the machine-local keyfile lives in a user-private
 * key directory OUTSIDE the data directory, so copying or backing up the data directory
 * never yields both the ciphertext and its decryption key.
 */
import { createHash } from 'node:crypto';
import { chmodSync, lstatSync, mkdirSync, realpathSync, type Stats } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { platform as runtimePlatform } from 'node:process';
import { fail } from './errors.ts';
import { assertOutsideDataDir, canonicalProspectivePath } from './vault-key-path.ts';
import { readBoundedUtf8 } from './fs-atomic.ts';

export const LEGACY_COLOCATED_KEY_FILENAME = '.vault.key';
export const VAULT_KEY_REPO_PREFIX = 'sovereign-eforms';

const KEY_BYTES = 32;
const HEX_KEY_LENGTH = KEY_BYTES * 2;
const MAX_KEYFILE_BYTES = 1024;
const HASH_PREFIX_LENGTH = 16;
const KEY_DIR_MODE = 0o700;
const POSIX_GROUP_OTHER_MASK = 0o077;

type EnvMap = Readonly<Record<string, string | undefined>>;

/** Returns lstat for path, or null when it does not exist. */
export function lstatOrNull(path: string): Stats | null {
  try {
    return lstatSync(path);
  } catch (err) {
    if (err instanceof Error && 'code' in err && err.code === 'ENOENT') return null;
    throw err;
  }
}

function nonEmpty(value: string | undefined): string | undefined {
  return value !== undefined && value.trim().length > 0 ? value.trim() : undefined;
}

function defaultKeyDir(envMap: EnvMap): string {
  if (runtimePlatform === 'win32') {
    const local = nonEmpty(envMap['LOCALAPPDATA']);
    return join(local ?? join(homedir(), 'AppData', 'Local'), 'sovereign-suite', 'keys');
  }
  const xdg = nonEmpty(envMap['XDG_CONFIG_HOME']);
  return join(xdg ?? join(homedir(), '.config'), 'sovereign-suite', 'keys');
}

/** Creates or tightens the external key directory to 0700 and rejects symlinked key directories. */
export function ensurePrivateKeyDir(dir: string): string {
  const abs = resolve(dir);
  mkdirSync(abs, { recursive: true, mode: KEY_DIR_MODE });
  const st = lstatSync(abs);
  if (st.isSymbolicLink() || !st.isDirectory()) {
    fail('FS_SECURITY', `Vault key directory is not a real directory: ${abs}`);
  }
  if (runtimePlatform !== 'win32') chmodSync(abs, KEY_DIR_MODE);
  return realpathSync(abs);
}

function derivedKeyFilename(safeDataDir: string): string {
  const canonical = canonicalProspectivePath(safeDataDir);
  const digest = createHash('sha256').update(`${VAULT_KEY_REPO_PREFIX}\0${canonical}`, 'utf8').digest('hex');
  return `${VAULT_KEY_REPO_PREFIX}-${digest.slice(0, HASH_PREFIX_LENGTH)}.key`;
}

/** Resolved external key location for one data directory. */
export interface ExternalKeyLocation {
  readonly keyPath: string;
  readonly keyDir: string;
  readonly legacyPath: string;
}

function explicitKeyFile(opts: { readonly keyFilePath?: string }, envMap: EnvMap): string | undefined {
  return opts.keyFilePath ?? nonEmpty(envMap['SOVEREIGN_VAULT_KEYFILE']);
}

/**
 * Resolves the external keyfile path and enforces S7-09 separation.
 * Precedence: options.keyFilePath -> SOVEREIGN_VAULT_KEYFILE -> SOVEREIGN_KEY_DIR/<derived> -> default user key dir/<derived>.
 */
export function resolveExternalKeyLocation(
  safeDataDir: string,
  opts: { readonly keyFilePath?: string },
  envMap: EnvMap,
): ExternalKeyLocation {
  const legacyPath = join(safeDataDir, LEGACY_COLOCATED_KEY_FILENAME);
  const explicitFile = explicitKeyFile(opts, envMap);
  if (explicitFile !== undefined) {
    if (!isAbsolute(explicitFile)) fail('VAULT_KEY_LOCATION', 'Explicit vault keyfile path must be absolute.');
    assertOutsideDataDir(explicitFile, safeDataDir, 'explicit vault keyfile');
    return { keyPath: resolve(explicitFile), keyDir: dirname(resolve(explicitFile)), legacyPath };
  }
  const configuredDir = nonEmpty(envMap['SOVEREIGN_KEY_DIR']);
  const keyDir = configuredDir ?? defaultKeyDir(envMap);
  assertOutsideDataDir(keyDir, safeDataDir, 'SOVEREIGN_KEY_DIR / default key directory');
  const keyPath = join(resolve(keyDir), derivedKeyFilename(safeDataDir));
  assertOutsideDataDir(keyPath, safeDataDir, 'vault keyfile');
  return { keyPath, keyDir: resolve(keyDir), legacyPath };
}

function assertKeyFileSafe(path: string, st: Stats): void {
  if (st.isSymbolicLink() || !st.isFile()) {
    fail('FS_SECURITY', `Refusing to read symlinked or non-regular vault keyfile: ${path}`);
  }
  if (runtimePlatform !== 'win32' && (st.mode & POSIX_GROUP_OTHER_MASK) !== 0) {
    fail('VAULT_KEY_PERMISSIONS', `Vault keyfile permissions must be 0600 (owner-only): ${path}`);
  }
}

/** Reads and validates a 32-byte hex keyfile, or returns null when absent. */
export function readKeyFileOrNull(path: string): Buffer | null {
  const st = lstatOrNull(path);
  if (st === null) return null;
  assertKeyFileSafe(path, st);
  const hex = readBoundedUtf8(path, MAX_KEYFILE_BYTES).trim();
  if (hex.length !== HEX_KEY_LENGTH || !/^[0-9a-f]+$/i.test(hex)) {
    fail('VAULT_KEY_INVALID', 'Vault keyfile is corrupted or not a 32-byte hex key.');
  }
  return Buffer.from(hex, 'hex');
}
