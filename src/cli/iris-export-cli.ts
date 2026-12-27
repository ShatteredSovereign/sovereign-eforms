/**
 * CLI helpers for sef export-iris transmitter flags and missing-field hints.
 */
import { assertTaxYear, fail, writeJsonAtomic, writeTextAtomic, type TaxYear } from '../core/index.ts';
import { loadStore, saveStore, type EformsStore } from '../domain/index.ts';
import { resolveModuleDataDir } from '../module-contract/index.ts';
import { exportIrisXml } from '../transmitters/index.ts';
import { requireFlag } from './args.ts';
import { assertEnumFlag } from './flags.ts';
import { persistCliTcc, presentCliValue } from './iris-cli-tcc.ts';
import { applyEntityProfileFlag } from './profile-commands.ts';

const IRIS_TYPES: ReadonlySet<string> = new Set(['O', 'C', 'R']);
const IRIS_TESTS: ReadonlySet<string> = new Set(['T', 'P']);
const IRIS_CORRECTIONS: ReadonlySet<string> = new Set(['type1', 'type2']);

function missingIrisFlags(store: EformsStore, flags: ReadonlyMap<string, string>): string[] {
  const payer = store.payers[0];
  const missing: string[] = [];
  if (presentCliValue(flags.get('tcc')) === undefined && presentCliValue(payer?.irisTcc) === undefined) missing.push('--tcc');
  if (presentCliValue(flags.get('phone')) === undefined && presentCliValue(payer?.phone) === undefined) missing.push('--phone');
  if (presentCliValue(flags.get('test')) === undefined) missing.push('--test');
  return missing;
}

/** Apply --entity-profile / --tcc, then name every missing IRIS transmitter CLI flag. */
export function prepareIrisCliExport(
  store: EformsStore,
  flags: ReadonlyMap<string, string>,
): boolean {
  const profileApplied = applyEntityProfileFlag(store, flags) !== undefined;
  const tccApplied = persistCliTcc(store, flags);
  const missing = missingIrisFlags(store, flags);
  if (missing.length > 0) {
    fail('INVALID_INPUT', `Missing required IRS transmitter flag(s): ${missing.join(', ')}`);
  }
  return profileApplied || tccApplied;
}

function resolveDataDir(flags: ReadonlyMap<string, string>): string {
  const base = flags.get('data-dir') ?? '.sovereign-eforms';
  return resolveModuleDataDir(base);
}

function resolveYear(flags: ReadonlyMap<string, string>, fallback: TaxYear): TaxYear {
  const raw = flags.get('year');
  return raw !== undefined ? assertTaxYear(Number(raw)) : fallback;
}

function irisTypeFlags(flags: ReadonlyMap<string, string>): Pick<NonNullable<Parameters<typeof exportIrisXml>[2]>, 'transmissionTypeCd' | 'testCd' | 'correctionKind'> {
  const type = assertEnumFlag(flags.get('type'), IRIS_TYPES, 'type');
  const test = assertEnumFlag(flags.get('test'), IRIS_TESTS, 'test');
  const kind = assertEnumFlag(flags.get('correction'), IRIS_CORRECTIONS, 'correction');
  return {
    ...(type === 'O' || type === 'C' || type === 'R' ? { transmissionTypeCd: type } : {}),
    ...(test === 'T' || test === 'P' ? { testCd: test } : {}),
    ...(kind === 'type1' || kind === 'type2' ? { correctionKind: kind } : {}),
  };
}

function irisCliOptions(flags: ReadonlyMap<string, string>): NonNullable<Parameters<typeof exportIrisXml>[2]> {
  const receipt = flags.get('receipt');
  const phone = flags.get('phone');
  return {
    ...irisTypeFlags(flags),
    ...(receipt !== undefined ? { originalReceiptId: receipt } : {}),
    ...(phone !== undefined ? { contactPhone: phone } : {}),
    ...(flags.get('include-non-reportable') === 'true' ? { includeNonReportable: true } : {}),
  };
}

/** Export deterministic IRS IRIS XML + SHA-256 manifest and Form 1096 summary atomically to disk. */
export function cmdExportIris(flags: ReadonlyMap<string, string>): unknown {
  const dir = resolveDataDir(flags);
  const store = loadStore(dir);
  if (prepareIrisCliExport(store, flags)) saveStore(dir, store);
  const outPath = requireFlag(flags, 'out');
  const result = exportIrisXml(store, resolveYear(flags, store.settings.taxYear), irisCliOptions(flags));
  writeTextAtomic(outPath, result.xml);
  writeJsonAtomic(`${outPath}.manifest.json`, result.manifest);
  writeJsonAtomic(`${outPath}.form1096.json`, result.form1096);
  return { outPath, manifest: result.manifest, form1096: result.form1096 };
}
