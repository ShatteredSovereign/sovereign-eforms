/**
 * CLI handlers for client-file rollover and portable binder export.
 * Never prints unmasked TINs.
 */
import { assertSafeId, assertTaxYear } from '../core/index.ts';
import { parseJsonSafe, readBoundedUtf8 } from '../core/index.ts';
import {
  exportClientEformsArchive,
  loadStore,
  rolloverClientYear,
  saveStore,
  verifyClientEformsArchive,
} from '../domain/index.ts';
import { resolveModuleDataDir } from '../module-contract/index.ts';
import { requireFlag } from './args.ts';

function resolveDataDir(flags: ReadonlyMap<string, string>): string {
  const base = flags.get('data-dir') ?? '.sovereign-eforms';
  return resolveModuleDataDir(base);
}

function optionalClientId(flags: ReadonlyMap<string, string>): string | undefined {
  const raw = flags.get('client');
  return raw !== undefined ? assertSafeId(raw, 'clientId') : undefined;
}

/** Roll a client file (or the whole store) from one tax year into the next. */
export function cmdRollover(flags: ReadonlyMap<string, string>): unknown {
  const dir = resolveDataDir(flags);
  const store = loadStore(dir);
  const clientId = optionalClientId(flags);
  const result = rolloverClientYear(store, {
    fromYear: assertTaxYear(Number(requireFlag(flags, 'from-year'))),
    toYear: assertTaxYear(Number(requireFlag(flags, 'to-year'))),
    ...(clientId !== undefined ? { clientId } : {}),
  });
  saveStore(dir, store);
  return {
    alreadyRolledOver: result.alreadyRolledOver,
    fromYear: result.record.fromYear,
    toYear: result.record.toYear,
    ...(result.record.clientId !== undefined ? { clientId: result.record.clientId } : {}),
    carriedPayerCount: result.record.carriedPayerIds.length,
    carriedRecipientCount: result.record.carriedRecipientIds.length,
    addedPayerIds: result.addedPayerIds,
    addedRecipientIds: result.addedRecipientIds,
    hash: result.record.hash,
  };
}

/** Export a masked per-client YoY binder and record the attachment on the store. */
export function cmdExportClientArchive(flags: ReadonlyMap<string, string>): unknown {
  const dir = resolveDataDir(flags);
  const store = loadStore(dir);
  const yearRaw = flags.get('year');
  const result = exportClientEformsArchive(store, {
    clientId: requireFlag(flags, 'client'),
    outDir: requireFlag(flags, 'out'),
    ...(yearRaw !== undefined ? { taxYear: assertTaxYear(Number(yearRaw)) } : {}),
  });
  saveStore(dir, store);
  return {
    outPath: result.outPath,
    sha256: result.sha256,
    kind: result.attachment.kind,
    relativePath: result.attachment.relativePath,
  };
}

/** Verify a masked client archive: schema, recursive secrets scan, and SHA-256. */
export function cmdVerifyClientArchive(flags: ReadonlyMap<string, string>): unknown {
  const raw = parseJsonSafe(readBoundedUtf8(requireFlag(flags, 'file')));
  return verifyClientEformsArchive(raw);
}
