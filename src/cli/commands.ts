/**
 * Standalone CLI command handlers for sovereign-eforms (sef).
 * Never leaks raw TINs to stdout; writes filing artifacts atomically to disk.
 */
import { assertTaxYear, readBoundedUtf8, TAX_YEAR_2026, writeJsonAtomic, writeTextAtomic, type TaxYear } from '../core/index.ts';
import {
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
  const payer = upsertPayer(store, {
    id: requireFlag(flags, 'id'),
    legalName: requireFlag(flags, 'name'),
    tin: requireFlag(flags, 'ein'),
    address: {
      street: requireFlag(flags, 'street'),
      city: requireFlag(flags, 'city'),
      state: requireFlag(flags, 'state'),
      zip: requireFlag(flags, 'zip'),
    },
    ...(tcc !== undefined ? { irisTcc: tcc } : {}),
    ...(bso !== undefined ? { bsoUserId: bso } : {}),
  });
  saveStore(dir, store);
  return { id: payer.id, legalName: payer.legalName, maskedTin: maskTin(payer.tin, 'EIN'), cfsfEnabled: payer.cfsfEnabled };
}

/** Import recipients and 1099-NEC / W-2 forms from a CSV file. */
export function cmdImportCsv(flags: ReadonlyMap<string, string>): unknown {
  const dir = resolveDataDir(flags);
  const store = loadStore(dir);
  const csvText = readBoundedUtf8(requireFlag(flags, 'file'));
  const summary = importFormsCsv(store, requireFlag(flags, 'payer'), resolveYear(flags, store.settings.taxYear), csvText);
  saveStore(dir, store);
  return summary;
}

/** Run fail-closed preflight validation across payers, recipients, and forms. */
export function cmdPreflight(flags: ReadonlyMap<string, string>): unknown {
  const dir = resolveDataDir(flags);
  const store = loadStore(dir);
  const rawCh = flags.get('channel') ?? 'all';
  const channel = rawCh === 'iris' || rawCh === 'efw2' ? rawCh : 'all';
  return runPreflight(store, resolveYear(flags, store.settings.taxYear), channel);
}

/** Export deterministic IRS IRIS XML + SHA-256 manifest atomically to disk. */
export function cmdExportIris(flags: ReadonlyMap<string, string>): unknown {
  const dir = resolveDataDir(flags);
  const store = loadStore(dir);
  const outPath = requireFlag(flags, 'out');
  const result = exportIrisXml(store, resolveYear(flags, store.settings.taxYear));
  writeTextAtomic(outPath, result.xml);
  writeJsonAtomic(`${outPath}.manifest.json`, result.manifest);
  return { outPath, manifest: result.manifest };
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
  const { url } = await startEformsServer({ dataDir: dir, port: Number.isSafeInteger(port) ? port : 0 });
  return { url, bind: '127.0.0.1' };
}
