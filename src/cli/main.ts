/**
 * Standalone CLI dispatcher for sovereign-eforms (sef).
 */
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { EformsError } from '../core/index.ts';
import { maskedProfileMessage } from '../import/index.ts';
import { findPackageFacts } from '../support/package-facts.ts';
import { parseCliArgs } from './args.ts';
import { cmdExportClientArchive, cmdRollover, cmdVerifyClientArchive } from './client-commands.ts';
import {
  cmdExportEfw2,
  cmdImportCsv,
  cmdInit,
  cmdLicense,
  cmdPayer,
  cmdPreflight,
  cmdProfileImport,
  cmdUi,
  LICENSE_HELP,
} from './commands.ts';
import { cmdExportIris } from './iris-export-cli.ts';
import { assertCommandFlags, assertMetaCommandFlags } from './flags.ts';
import {
  BILLING_HELP,
  cmdCheckUpdate,
  cmdWhatsNew,
  maybeEmitBuildAgeHint,
  SUPPORT_INFO_HELP,
  trySupportOrBillingCommand,
} from './meta-commands.ts';

const CLI_VERSION = findPackageFacts(dirname(fileURLToPath(import.meta.url))).version;
const VERSION_TOKENS: ReadonlySet<string> = new Set(['version', '--version', '-V', '-v']);
const HELP_TOKENS: ReadonlySet<string> = new Set(['help', '--help', '-h']);

const HELP_TEXT = [
  `sovereign-eforms (sef) v${CLI_VERSION} — Local-first 1099 / 1098 / W-2 / W-3 & IRS IRIS / SSA EFW2 CLI`,
  'Commands:',
  '  init         --data-dir <dir> [--year 2025|2026]',
  '  payer        --data-dir <dir> --id <id> --name <name> --ein <ein> --street <s> --city <c> --state <st> --zip <z> [--country <cc>] [--tcc <5-char>] [--phone <digits>] [--client <id>] [--engagement <id>] [--entity-profile <path>]',
  '  profile      import <path> [--data-dir <dir>] [--id <payerId>]',
  '  import-csv   --data-dir <dir> --payer <id> --file <path> [--year 2025|2026] [--client <id>] [--entity-profile <path>]',
  '  preflight    --data-dir <dir> [--year 2025|2026] [--channel all|iris|efw2] [--entity-profile <path>]',
  '  export-iris  --data-dir <dir> --out <file.xml> [--year 2025|2026] [--type O|C|R] [--test T|P] [--tcc <5-char>] [--receipt <id>] [--phone <digits>] [--include-non-reportable] [--entity-profile <path>]',
  '  export-efw2  --data-dir <dir> --payer <id> --out <file.efw2> [--year 2025|2026] [--entity-profile <path>]',
  '  rollover     --data-dir <dir> --from-year 2025 --to-year 2026 [--client <id>]',
  '  export-client-archive --data-dir <dir> --client <id> --out <dir> [--year 2025|2026]',
  '  verify-client-archive --file <client-archive.json>',
  '  ui           --data-dir <dir> [--host 127.0.0.1|localhost] [--port <port>] [--open|--no-open]',
  LICENSE_HELP,
  '  check-update [--json] (manual, zero telemetry; prints local changelog delta)',
  '  whats-new    [--all] [--peek] [--state <path>]',
  '  feedback     (print GitHub repository, star & issue links)',
  SUPPORT_INFO_HELP,
  BILLING_HELP,
  'Flags: --version | -V | -v | --help | -h [--json] | Feedback & issues: https://github.com/ShatteredSovereign/sovereign-eforms/issues',
].join('\n');

type CommandHandler = (flags: ReadonlyMap<string, string>) => unknown;

const COMMANDS: ReadonlyMap<string, CommandHandler> = new Map([
  ['init', cmdInit],
  ['payer', cmdPayer],
  ['profile', cmdProfileImport],
  ['import-csv', cmdImportCsv],
  ['preflight', cmdPreflight],
  ['export-iris', cmdExportIris],
  ['export-efw2', cmdExportEfw2],
  ['rollover', cmdRollover],
  ['export-client-archive', cmdExportClientArchive],
  ['verify-client-archive', cmdVerifyClientArchive],
  ['ui', cmdUi],
  ['license', cmdLicense],
  ['check-update', cmdCheckUpdate],
  ['whats-new', cmdWhatsNew],
  ['feedback', () => ({ repository: 'https://github.com/ShatteredSovereign/sovereign-eforms', issues: 'https://github.com/ShatteredSovereign/sovereign-eforms/issues/new/choose', star: 'https://github.com/ShatteredSovereign/sovereign-eforms' })],
]);

function isVersionRequest(command: string, flags: ReadonlyMap<string, string>): boolean {
  return VERSION_TOKENS.has(command) || flags.has('version');
}

function isHelpRequest(command: string, flags: ReadonlyMap<string, string>): boolean {
  return HELP_TOKENS.has(command) || flags.has('help');
}

function formatHelp(asJson: boolean): string {
  return asJson ? `${JSON.stringify({ help: HELP_TEXT }, null, 2)}\n` : `${HELP_TEXT}\n`;
}

async function executeHandler(
  handler: CommandHandler,
  flags: ReadonlyMap<string, string>,
  writeStdout: (text: string) => void,
  writeStderr: (text: string) => void,
): Promise<number> {
  try {
    const result = await handler(flags);
    writeStdout(formatHandlerResult(result));
    return 0;
  } catch (err) {
    const payload = err instanceof EformsError
      ? { error: err.code, message: maskedProfileMessage(err.message) }
      : { error: 'UNKNOWN', message: maskedProfileMessage(err instanceof Error ? err.message : String(err)) };
    writeStderr(`${JSON.stringify(payload)}\n`);
    return 1;
  }
}

function formatHandlerResult(result: unknown): string {
  if (typeof result === 'string') return result.endsWith('\n') ? result : `${result}\n`;
  return `${JSON.stringify(result, null, 2)}\n`;
}

function failCli(writeStderr: (text: string) => void, err: unknown): number {
  const payload = err instanceof EformsError
    ? { error: err.code, message: maskedProfileMessage(err.message) }
    : { error: 'UNKNOWN', message: maskedProfileMessage(err instanceof Error ? err.message : String(err)) };
  writeStderr(`${JSON.stringify(payload)}\n`);
  return 1;
}

/** Run the CLI with explicit argv and output callbacks; returns process exit code. */
export async function runCli(
  argv: readonly string[],
  writeStdout: (text: string) => void = (t) => { process.stdout.write(t); },
  writeStderr: (text: string) => void = (t) => { process.stderr.write(t); },
): Promise<number> {
  maybeEmitBuildAgeHint(process.stderr.isTTY, Boolean(process.env['CI']), writeStderr);
  try {
    if (argv[0] !== undefined) assertMetaCommandFlags(argv[0], argv);
  } catch (err) {
    return failCli(writeStderr, err);
  }
  const envPublicKey = process.env['SOVEREIGN_LICENSE_PUBLIC_KEY'];
  const metaOut = trySupportOrBillingCommand(argv, {
    appSlug: 'eforms',
    taxPackVersion: '2026.1',
    ...(envPublicKey === undefined ? {} : { envPublicKey }),
  });
  if (metaOut !== null) {
    writeStdout(`${metaOut}\n`);
    return 0;
  }
  try {
    return await dispatchCli(argv, writeStdout, writeStderr);
  } catch (err) {
    return failCli(writeStderr, err);
  }
}

async function dispatchCli(
  argv: readonly string[],
  writeStdout: (text: string) => void,
  writeStderr: (text: string) => void,
): Promise<number> {
  const { command, flags } = parseCliArgs(argv);
  if (isVersionRequest(command, flags)) {
    writeStdout(`${CLI_VERSION}\n`);
    return 0;
  }
  const handler = COMMANDS.get(command);
  if (isHelpRequest(command, flags)) {
    assertCommandFlags(HELP_TOKENS.has(command) ? command : 'help', flags);
    writeStdout(formatHelp(flags.has('json')));
    return 0;
  }
  if (handler === undefined) {
    writeStderr(`${JSON.stringify({ error: 'INVALID_INPUT', message: `Unknown command: ${command}` })}\n`);
    return 1;
  }
  assertCommandFlags(command, flags);
  return executeHandler(handler, flags, writeStdout, writeStderr);
}
