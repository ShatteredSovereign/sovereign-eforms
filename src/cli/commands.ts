/**
 * Standalone CLI command handlers for sovereign-eforms (sef).
 * Never leaks raw TINs to stdout; writes filing artifacts atomically to disk.
 */
import { assertTaxYear, EformsError, readBoundedUtf8, TAX_YEAR_2026, writeJsonAtomic, writeTextAtomic, type TaxYear } from '../core/index.ts';
import {
  bindPayerClient,
  initStore,
  loadStore,
  maskTin,
  runPreflight,
  saveStore,
  upsertPayer,
} from '../domain/index.ts';
import { importFormsCsv } from '../import/index.ts';
import { resolveModuleDataDir } from '../module-contract/index.ts';
import { exportEfw2, exportIrisXml } from '../transmitters/index.ts';
import { startEformsServer } from '../ui/index.ts';
import { requireFlag } from './args.ts';
import { assertEnumFlag } from './flags.ts';

const CHANNELS: ReadonlySet<string> = new Set(['all', 'iris', 'efw2']);
const IRIS_TYPES: ReadonlySet<string> = new Set(['O', 'C', 'R']);
const IRIS_TESTS: ReadonlySet<string> = new Set(['T', 'P']);
const IRIS_CORRECTIONS: ReadonlySet<string> = new Set(['type1', 'type2']);
const MAX_PORT = 65_535;

function resolveDataDir(flags: ReadonlyMap<string, string>): string {
  const base = flags.get('data-dir') ?? '.sovereign-eforms';
  return resolveModuleDataDir(base);
}

function resolveYear(flags: ReadonlyMap<string, string>, fallback: TaxYear = TAX_YEAR_2026): TaxYear {
  const raw = flags.get('year');
  return raw !== undefined ? assertTaxYear(Number(raw)) : fallback;
}

/** Initialize a new sovereign-eforms data directory. */
export function cmdInit(flags: ReadonlyMap<string, string>): unknown {
  const dir = resolveDataDir(flags);
  const year = resolveYear(flags);
  const store = initStore(dir, year);
  return { ok: true, dataDir: dir, taxYear: store.settings.taxYear };
}

/** Add or update a payer record (returns masked EIN only). */
export function cmdPayer(flags: ReadonlyMap<string, string>): unknown {
  const dir = resolveDataDir(flags);
  const store = loadStore(dir);
  const tcc = flags.get('tcc');
  const bso = flags.get('bso');
  const phone = flags.get('phone');
  const clientId = flags.get('client');
  const engagementId = flags.get('engagement');
  const payer = upsertPayer(store, {
    id: requireFlag(flags, 'id'),
    legalName: requireFlag(flags, 'name'),
    tin: requireFlag(flags, 'ein'),
    address: {
      street: requireFlag(flags, 'street'),
      city: requireFlag(flags, 'city'),
      state: requireFlag(flags, 'state'),
      zip: requireFlag(flags, 'zip'),
      ...(flags.has('country') ? { country: requireFlag(flags, 'country') } : {}),
    },
    ...(tcc !== undefined ? { irisTcc: tcc } : {}),
    ...(bso !== undefined ? { bsoUserId: bso } : {}),
    ...(phone !== undefined ? { phone } : {}),
    ...(clientId !== undefined ? { clientId } : {}),
    ...(engagementId !== undefined ? { engagementId } : {}),
  });
  saveStore(dir, store);
  return {
    id: payer.id,
    legalName: payer.legalName,
    maskedTin: maskTin(payer.tin, 'EIN'),
    cfsfEnabled: payer.cfsfEnabled,
    ...(payer.clientId !== undefined ? { clientId: payer.clientId } : {}),
  };
}

/** Import recipients and 1099-NEC / W-2 forms from a CSV file. */
export function cmdImportCsv(flags: ReadonlyMap<string, string>): unknown {
  const dir = resolveDataDir(flags);
  const store = loadStore(dir);
  const csvText = readBoundedUtf8(requireFlag(flags, 'file'));
  const payerId = requireFlag(flags, 'payer');
  const clientId = flags.get('client');
  if (clientId !== undefined) bindPayerClient(store, payerId, clientId);
  const summary = importFormsCsv(store, payerId, resolveYear(flags, store.settings.taxYear), csvText);
  saveStore(dir, store);
  return summary;
}

/** Run fail-closed preflight validation across payers, recipients, and forms. */
export function cmdPreflight(flags: ReadonlyMap<string, string>): unknown {
  const dir = resolveDataDir(flags);
  const store = loadStore(dir);
  const rawCh = assertEnumFlag(flags.get('channel') ?? 'all', CHANNELS, 'channel') ?? 'all';
  const channel = rawCh === 'iris' || rawCh === 'efw2' ? rawCh : 'all';
  return runPreflight(store, resolveYear(flags, store.settings.taxYear), channel);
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
  const outPath = requireFlag(flags, 'out');
  const result = exportIrisXml(store, resolveYear(flags, store.settings.taxYear), irisCliOptions(flags));
  writeTextAtomic(outPath, result.xml);
  writeJsonAtomic(`${outPath}.manifest.json`, result.manifest);
  writeJsonAtomic(`${outPath}.form1096.json`, result.form1096);
  return { outPath, manifest: result.manifest, form1096: result.form1096 };
}

/** Export exact 512-byte SSA EFW2 file + SHA-256 manifest atomically to disk. */
export function cmdExportEfw2(flags: ReadonlyMap<string, string>): unknown {
  const dir = resolveDataDir(flags);
  const store = loadStore(dir);
  const outPath = requireFlag(flags, 'out');
  const result = exportEfw2(store, requireFlag(flags, 'payer'), resolveYear(flags, store.settings.taxYear));
  writeTextAtomic(outPath, result.content);
  writeJsonAtomic(`${outPath}.manifest.json`, result.manifest);
  return { outPath, manifest: result.manifest };
}

/** Start the loopback-only 127.0.0.1 Web UI server. */
export async function cmdUi(flags: ReadonlyMap<string, string>): Promise<unknown> {
  const dir = resolveDataDir(flags);
  const port = Number(flags.get('port') ?? '0');
  if (!Number.isSafeInteger(port) || port < 0 || port > MAX_PORT) {
    throw new EformsError('INVALID_INPUT', 'Invalid --port: expected an integer 0..65535'); // fail-closed CLI port
  }
  const { url } = await startEformsServer({ dataDir: dir, port });
  return { url, bind: '127.0.0.1' };
}
