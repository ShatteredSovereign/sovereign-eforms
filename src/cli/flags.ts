/**
 * Per-command CLI flag allowlists. Unknown flags fail closed (FM-026).
 */
import { fail } from '../core/index.ts';

const COMMAND_FLAGS: ReadonlyMap<string, ReadonlySet<string>> = new Map([
  ['init', new Set(['data-dir', 'year'])],
  ['payer', new Set(['data-dir', 'id', 'name', 'ein', 'street', 'city', 'state', 'zip', 'country', 'tcc', 'phone', 'bso', 'client', 'engagement', 'entity-profile'])],
  ['import-csv', new Set(['data-dir', 'payer', 'file', 'year', 'client', 'entity-profile'])],
  ['profile', new Set(['data-dir', 'file', 'id'])],
  ['rollover', new Set(['data-dir', 'from-year', 'to-year', 'client'])],
  ['export-client-archive', new Set(['data-dir', 'client', 'out', 'year'])],
  ['verify-client-archive', new Set(['file'])],
  ['preflight', new Set(['data-dir', 'year', 'channel', 'entity-profile'])],
  ['export-iris', new Set(['data-dir', 'out', 'year', 'type', 'test', 'receipt', 'phone', 'tcc', 'correction', 'include-non-reportable', 'entity-profile'])],
  ['export-efw2', new Set(['data-dir', 'payer', 'out', 'year', 'entity-profile'])],
  ['ui', new Set(['data-dir', 'port', 'host', 'open', 'no-open'])],
  ['license', new Set(['action', 'data-dir', 'key', 'file', 'license-file', 'stdin', 'public-key-file', 'as-of', 'json'])],
  ['check-update', new Set(['json'])],
  ['whats-new', new Set(['all', 'peek', 'state'])],
  ['feedback', new Set()],
  ['help', new Set(['json', 'help'])],
  ['--help', new Set(['json', 'help'])],
  ['-h', new Set(['json', 'help'])],
]);

const META_FLAGS: ReadonlyMap<string, ReadonlySet<string>> = new Map([
  ['support-info', new Set(['json', 'license-file', 'public-key-file'])],
  ['--support-info', new Set(['json', 'license-file', 'public-key-file'])],
  ['billing', new Set(['json', 'license-file', 'public-key-file'])],
  ['--billing', new Set(['json', 'license-file', 'public-key-file'])],
]);

function collectFlags(argv: readonly string[]): string[] {
  const names: string[] = [];
  for (const token of argv) {
    if (token.startsWith('--')) names.push(token.slice(2));
  }
  return names;
}

function assertKnown(names: readonly string[], allowed: ReadonlySet<string>, command: string): void {
  for (const name of names) {
    if (!allowed.has(name)) fail('UNKNOWN_CLI_FLAG', `Unknown flag --${name} for command ${command}`);
  }
}

/** Reject unknown flags on support-info / billing argv (command already consumed). */
export function assertMetaCommandFlags(command: string, argv: readonly string[]): void {
  const allowed = META_FLAGS.get(command);
  if (allowed === undefined) return;
  assertKnown(collectFlags(argv), allowed, command);
}

/** Reject unknown flags for a parsed CLI command. */
export function assertCommandFlags(command: string, flags: ReadonlyMap<string, string>): void {
  const allowed = COMMAND_FLAGS.get(command);
  if (allowed === undefined) return;
  assertKnown([...flags.keys()], allowed, command);
}

/** Parse a closed enum CLI flag or fail with INVALID_INPUT. */
export function assertEnumFlag(raw: string | undefined, allowed: ReadonlySet<string>, label: string): string | undefined {
  if (raw === undefined) return undefined;
  if (!allowed.has(raw)) fail('INVALID_INPUT', `Invalid --${label}: ${raw}`);
  return raw;
}
