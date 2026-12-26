/**
 * Standalone CLI dispatcher for sovereign-eforms (sef).
 */
import { EformsError } from '../core/index.ts';
import { parseCliArgs } from './args.ts';
import { checkForUpdate } from './check-update.ts';
import {
  cmdExportEfw2,
  cmdExportIris,
  cmdImportCsv,
  cmdInit,
  cmdPayer,
  cmdPreflight,
  cmdUi,
} from './commands.ts';
import { maybeEmitBuildAgeHint } from './update-notice.ts';
import { BILLING_HELP, SUPPORT_INFO_HELP, trySupportOrBillingCommand } from './support-info-cli.ts';

const HELP_TEXT = [
  'sovereign-eforms (sef) — Local-first 1099 / 1098 / W-2 / W-3 & IRS IRIS / SSA EFW2 CLI',
  'Commands:',
  '  init         --data-dir <dir> [--year 2025|2026]',
  '  payer        --data-dir <dir> --id <id> --name <name> --ein <ein> --street <s> --city <c> --state <st> --zip <z> [--tcc <5-char>]',
  '  import-csv   --data-dir <dir> --payer <id> --file <path> [--year 2025|2026]',
  '  preflight    --data-dir <dir> [--year 2025|2026] [--channel all|iris|efw2]',
  '  export-iris  --data-dir <dir> --out <file.xml> [--year 2025|2026]',
  '  export-efw2  --data-dir <dir> --payer <id> --out <file.efw2> [--year 2025|2026]',
  '  ui           --data-dir <dir> [--port <port>]',
  '  check-update (manual, zero telemetry)',
  '  feedback     (print GitHub repository, star & issue links)',
  SUPPORT_INFO_HELP,
  BILLING_HELP,
  'Flags: --json (structured JSON output, default) | Feedback & issues: https://github.com/ShatteredSovereign/sovereign-eforms/issues',
].join('\n');

const COMMANDS: ReadonlyMap<string, (flags: ReadonlyMap<string, string>) => unknown> = new Map([
  ['init', cmdInit],
  ['payer', cmdPayer],
  ['import-csv', cmdImportCsv],
  ['preflight', cmdPreflight],
  ['export-iris', cmdExportIris],
  ['export-efw2', cmdExportEfw2],
  ['ui', cmdUi],
  ['check-update', () => checkForUpdate()],
  ['feedback', () => ({ repository: 'https://github.com/ShatteredSovereign/sovereign-eforms', issues: 'https://github.com/ShatteredSovereign/sovereign-eforms/issues/new/choose', star: 'https://github.com/ShatteredSovereign/sovereign-eforms' })],
]);

function dispatch(command: string, flags: ReadonlyMap<string, string>): unknown {
  const handler = COMMANDS.get(command);
  if (handler === undefined) return { help: HELP_TEXT };
  return handler(flags);
}

/** Run the CLI with explicit argv and output callbacks; returns process exit code. */
export async function runCli(
  argv: readonly string[],
  writeStdout: (text: string) => void = (t) => { process.stdout.write(t); },
  writeStderr: (text: string) => void = (t) => { process.stderr.write(t); },
): Promise<number> {
  maybeEmitBuildAgeHint(process.stderr.isTTY, Boolean(process.env['CI']), writeStderr);
  const metaOut = trySupportOrBillingCommand(argv, { appSlug: 'eforms', taxPackVersion: '2026.1' });
  if (metaOut !== null) {
    writeStdout(`${metaOut}\n`);
    return 0;
  }
  const { command, flags } = parseCliArgs(argv);
  try {
    const result = await dispatch(command, flags);
    writeStdout(`${JSON.stringify(result, null, 2)}\n`);
    return 0;
  } catch (err) {
    const payload = err instanceof EformsError
      ? { error: err.code, message: err.message }
      : { error: 'UNKNOWN', message: err instanceof Error ? err.message : String(err) };
    writeStderr(`${JSON.stringify(payload)}\n`);
    return 1;
  }
}
