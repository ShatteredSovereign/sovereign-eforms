/**
 * Deterministic CLI argument parser using Map (FM-026: no untrusted plain-object indexing).
 */
import { fail } from '../core/index.ts';

/** Parsed CLI subcommand name and double-dash flag values. */
export interface ParsedCliArgs {
  readonly command: string;
  readonly flags: ReadonlyMap<string, string>;
}

function readFlagValue(argv: readonly string[], index: number): { value: string; advance: number } {
  const next = argv[index + 1];
  if (next === undefined || next.startsWith('--')) {
    return { value: 'true', advance: 0 };
  }
  return { value: next, advance: 1 };
}

function consumeProfileImport(argv: readonly string[], flags: Map<string, string>): number {
  if (argv[1] !== 'import') {
    fail('INVALID_INPUT', 'Expected: profile import <path>');
  }
  const maybePath = argv[2];
  if (maybePath !== undefined && !maybePath.startsWith('--')) {
    flags.set('file', maybePath);
    return 3;
  }
  return 2;
}

/** Parse argv tokens into command + flag map. */
export function parseCliArgs(argv: readonly string[]): ParsedCliArgs {
  const command = argv[0] ?? 'help';
  const flags = new Map<string, string>();
  let i = command === 'profile' ? consumeProfileImport(argv, flags) : 1;
  for (; i < argv.length; i++) {
    const token = argv[i] ?? '';
    if (!token.startsWith('--')) {
      fail('INVALID_INPUT', `Unexpected argument: ${token}`);
    }
    const { value, advance } = readFlagValue(argv, i);
    flags.set(token.slice(2), value);
    i += advance;
  }
  return { command, flags };
}

/** Retrieve a required CLI flag or fail with INVALID_INPUT. */
export function requireFlag(flags: ReadonlyMap<string, string>, name: string): string {
  const val = flags.get(name);
  if (val === undefined || val.trim().length === 0) {
    fail('INVALID_INPUT', `Missing required flag: --${name}`);
  }
  return val.trim();
}
