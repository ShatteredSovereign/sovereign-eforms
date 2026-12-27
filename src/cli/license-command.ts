/**
 * `sef license status|activate|deactivate`: offline Ed25519, zero phone-home.
 * Status output reports the key fingerprint only and never prints email or the raw key.
 */
import { existsSync } from 'node:fs';
import { fail } from '../core/index.ts';
import { resolveModuleDataDir } from '../module-contract/index.ts';
import { resolveLicensePublicKey } from '../support/license-public-key.ts';
import {
  activateLicenseKey,
  deactivateLicenseKey,
  getActiveLicenseStatus,
  type ActiveLicenseStatus,
} from '../support/license-store.ts';
import { readLicenseKeyFile } from '../support/support-info.ts';

const LICENSE_ACTIONS: ReadonlySet<string> = new Set(['status', 'activate', 'deactivate']);

function resolveDataDir(flags: ReadonlyMap<string, string>): string {
  return resolveModuleDataDir(flags.get('data-dir') ?? '.sovereign-eforms');
}

function publicKeyOf(flags: ReadonlyMap<string, string>): string | null {
  return resolveLicensePublicKey(flags.get('public-key-file'), process.env['SOVEREIGN_LICENSE_PUBLIC_KEY']);
}

function requirePublicKey(flags: ReadonlyMap<string, string>): string {
  const key = publicKeyOf(flags);
  if (key === null) fail('INVALID_INPUT', 'Ed25519 license public key is required.');
  return key;
}

function looksLikeKeyPath(value: string): boolean {
  return !value.startsWith('SOV1.') && existsSync(value);
}

function keyFromFileFlag(flags: ReadonlyMap<string, string>): string | undefined {
  const path = flags.get('file') ?? flags.get('license-file');
  if (path === undefined) return undefined;
  const text = readLicenseKeyFile(path);
  if (text === undefined) fail('INVALID_INPUT', 'License key file is missing or unreadable.');
  return text;
}

async function readStdinKey(): Promise<string | undefined> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
  }
  const text = Buffer.concat(chunks).toString('utf8').trim();
  return text === '' ? undefined : text;
}

function keyFromPositional(flags: ReadonlyMap<string, string>): string | undefined {
  const positional = flags.get('key')?.trim() ?? '';
  if (positional === '') return undefined;
  if (!looksLikeKeyPath(positional)) return positional;
  const fromPath = readLicenseKeyFile(positional);
  if (fromPath === undefined) fail('INVALID_INPUT', 'License key file is missing or unreadable.');
  return fromPath;
}

async function keyFromStdin(flags: ReadonlyMap<string, string>): Promise<string | undefined> {
  if (flags.get('stdin') !== 'true') return undefined;
  return readStdinKey();
}

async function licenseKeyFromFlags(flags: ReadonlyMap<string, string>): Promise<string> {
  const key = keyFromPositional(flags) ?? keyFromFileFlag(flags) ?? await keyFromStdin(flags);
  if (key !== undefined) return key;
  fail('INVALID_INPUT', 'Usage: sef license activate <key-or-file> [--key <key>] [--file <path>] [--stdin]');
}

function licenseAction(flags: ReadonlyMap<string, string>): string {
  const action = flags.get('action') ?? 'status';
  if (!LICENSE_ACTIONS.has(action)) {
    fail('INVALID_INPUT', 'Usage: sef license status | sef license activate <key-or-file> | sef license deactivate');
  }
  return action;
}

/** Dispatches `sef license status`, `activate`, and `deactivate`. */
export async function cmdLicense(flags: ReadonlyMap<string, string>): Promise<ActiveLicenseStatus> {
  const action = licenseAction(flags);
  const dir = resolveDataDir(flags);
  if (action === 'status') {
    return getActiveLicenseStatus(dir, publicKeyOf(flags), flags.get('as-of'));
  }
  if (action === 'deactivate') return deactivateLicenseKey(dir);
  return activateLicenseKey(dir, await licenseKeyFromFlags(flags), requirePublicKey(flags));
}

export const LICENSE_HELP =
  '  license      status|activate|deactivate [--data-dir <dir>] [--key <SOV1>] [--file <path>] [--stdin] [--public-key-file <path>] [--as-of YYYY-MM-DD]';
