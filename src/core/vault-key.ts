/**
 * Fail-closed vault key resolution and 0600 local keyfile management for sovereign-eforms.
 */
import { randomBytes } from 'node:crypto';
import { lstatSync, type Stats } from 'node:fs';
import { join } from 'node:path';
import { env as runtimeEnv, platform as runtimePlatform } from 'node:process';
import { fail } from './errors.ts';
import { ensureSafeDir, readBoundedUtf8, writeTextAtomic } from './fs-atomic.ts';
import { validateKeyMaterial, VAULT_KEY_BYTES, type VaultKeyMaterial } from './vault-crypto.ts';

export const LOCAL_VAULT_KEY_FILENAME = '.vault.key';

const HEX_KEY_LENGTH = VAULT_KEY_BYTES * 2;
const MAX_KEYFILE_BYTES = 1024;
const POSIX_GROUP_OTHER_MASK = 0o077;

/** Optional key configuration for encrypted store operations. */
export interface VaultKeyOptions {
  readonly vaultKey?: VaultKeyMaterial;
  readonly keyFilePath?: string;
  readonly requireExplicitKey?: boolean;
  readonly env?: Readonly<Record<string, string | undefined>>;
}

function safeLstatOrNull(keyPath: string): Stats | null {
  try {
    return lstatSync(keyPath);
  } catch (err) {
    if (err instanceof Error && 'code' in err && err.code === 'ENOENT') return null;
    throw err;
  }
}

function assertKeyFileSafe(keyPath: string, st: Stats): void {
  if (st.isSymbolicLink()) {
    fail('FS_SECURITY', `Refusing to read symlinked vault keyfile: ${keyPath}`);
  }
  if (runtimePlatform !== 'win32' && (st.mode & POSIX_GROUP_OTHER_MASK) !== 0) {
    fail('VAULT_KEY_PERMISSIONS', `Vault keyfile permissions must be 0600 (owner-only): ${keyPath}`);
  }
}

function readLocalKeyFileOrNull(keyPath: string): Buffer | null {
  const st = safeLstatOrNull(keyPath);
  if (st === null) return null;
  assertKeyFileSafe(keyPath, st);
  const hex = readBoundedUtf8(keyPath, MAX_KEYFILE_BYTES).trim();
  if (hex.length !== HEX_KEY_LENGTH || !/^[0-9a-f]+$/i.test(hex)) {
    fail('VAULT_KEY_INVALID', 'Vault keyfile is corrupted or not a 32-byte hex key.');
  }
  return Buffer.from(hex, 'hex');
}

function envVaultKey(envMap: Readonly<Record<string, string | undefined>>): string | undefined {
  const primary = envMap['SOVEREIGN_EFORMS_KEY'];
  if (primary !== undefined && primary.trim().length > 0) return primary;
  const shared = envMap['SOVEREIGN_VAULT_KEY'];
  if (shared !== undefined && shared.trim().length > 0) return shared;
  return undefined;
}

function resolveLocalKeyFile(
  dataDir: string,
  keyFilePath: string | undefined,
  envMap: Readonly<Record<string, string | undefined>>,
  mode: 'read' | 'write',
): Buffer {
  const safeDir = ensureSafeDir(dataDir);
  const keyPath = keyFilePath ?? envMap['SOVEREIGN_VAULT_KEYFILE'] ?? join(safeDir, LOCAL_VAULT_KEY_FILENAME);
  const existing = readLocalKeyFileOrNull(keyPath);
  if (existing !== null) return existing;
  if (mode === 'read') {
    fail('VAULT_KEY_REQUIRED', 'Encrypted store requires a vault key: set SOVEREIGN_EFORMS_KEY/SOVEREIGN_VAULT_KEY or restore .vault.key.');
  }
  const generated = randomBytes(VAULT_KEY_BYTES);
  writeTextAtomic(keyPath, generated.toString('hex') + '\n');
  return generated;
}

function isExplicitKeyRequired(
  opts: VaultKeyOptions,
  envMap: Readonly<Record<string, string | undefined>>,
): boolean {
  return opts.requireExplicitKey === true || envMap['SOVEREIGN_VAULT_REQUIRE_KEY'] === '1';
}

/**
 * Resolves encryption key material in strict priority order:
 * 1. Explicit options.vaultKey
 * 2. SOVEREIGN_EFORMS_KEY or SOVEREIGN_VAULT_KEY env var
 * 3. Machine-local 0600 keyfile (unless requireExplicitKey or SOVEREIGN_VAULT_REQUIRE_KEY=1)
 */
export function resolveVaultKey(
  dataDir: string,
  options: VaultKeyOptions | undefined,
  mode: 'read' | 'write',
): VaultKeyMaterial {
  const opts: VaultKeyOptions = options ?? {};
  if (opts.vaultKey !== undefined) {
    validateKeyMaterial(opts.vaultKey);
    return opts.vaultKey;
  }
  const envMap = opts.env ?? runtimeEnv;
  const fromEnv = envVaultKey(envMap);
  if (fromEnv !== undefined) return fromEnv;
  if (isExplicitKeyRequired(opts, envMap)) {
    fail('VAULT_KEY_REQUIRED', 'Explicit vault key required: set SOVEREIGN_EFORMS_KEY or SOVEREIGN_VAULT_KEY.');
  }
  return resolveLocalKeyFile(dataDir, opts.keyFilePath, envMap, mode);
}
