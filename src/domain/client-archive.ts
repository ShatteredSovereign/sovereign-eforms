/**
 * Portable per-client YoY binder export with recursive masking and SHA-256 checksums.
 * Full TINs are never written outside the encrypted vault.
 */
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import {
  assertInsideRoot,
  assertSafeId,
  assertTaxYear,
  ensureSafeDir,
  fail,
  writeJsonAtomic,
  type TaxYear,
} from '../core/index.ts';
import { appendAudit } from './audit.ts';
import { maskArchiveTree } from './archive-mask.ts';
import {
  archivePayers,
  archiveRecipients,
  clientRollovers,
  yearBinder,
  type YearBinder,
} from './client-archive-build.ts';
import { verifyClientEformsArchive } from './client-archive-verify.ts';
import { clientFileExists, listClientPayers, listClientRecipients, listClientYears } from './client-link.ts';
import type { ClientAttachmentRef, ClientYearRolloverRecord, EformsStore } from './types.ts';

const ARCHIVE_KIND = 'client-archive';
const ARCHIVE_FILENAME = 'client-archive.json';
const ARCHIVE_CONTRACT = 'sovereign.eforms.client-archive.v1';

/** Input for exporting a portable client-file binder. */
export interface ExportClientArchiveInput {
  readonly clientId: string;
  readonly taxYear?: TaxYear;
  readonly outDir: string;
}

/** Result of writing a client archive and recording the attachment reference. */
export interface ExportClientArchiveResult {
  readonly outPath: string;
  readonly sha256: string;
  readonly attachment: ClientAttachmentRef;
}

interface ClientArchiveManifest {
  readonly contract: typeof ARCHIVE_CONTRACT;
  readonly clientId: string;
  readonly generatedAt: string;
  readonly taxYears: readonly TaxYear[];
  readonly payers: readonly unknown[];
  readonly recipients: readonly unknown[];
  readonly years: readonly YearBinder[];
  readonly rollovers: readonly ClientYearRolloverRecord[];
  readonly sha256: string;
}

function yearsForExport(store: EformsStore, clientId: string, taxYear: TaxYear | undefined): TaxYear[] {
  if (taxYear !== undefined) return [assertTaxYear(taxYear)];
  const years = listClientYears(store, clientId);
  return years.length > 0 ? years : [store.settings.taxYear];
}

function hashManifestBody(body: Omit<ClientArchiveManifest, 'sha256'>): string {
  return createHash('sha256').update(JSON.stringify(body)).digest('hex');
}

function requireClientFile(store: EformsStore, clientId: string): void {
  if (!clientFileExists(store, clientId)) fail('NOT_FOUND', `Client file not found: ${clientId}`);
}

function buildManifest(store: EformsStore, clientId: string, taxYear: TaxYear | undefined): ClientArchiveManifest {
  requireClientFile(store, clientId);
  const years = yearsForExport(store, clientId, taxYear);
  const unsigned = {
    contract: ARCHIVE_CONTRACT,
    clientId,
    generatedAt: new Date().toISOString(),
    taxYears: years,
    payers: archivePayers(listClientPayers(store, clientId)),
    recipients: archiveRecipients(listClientRecipients(store, clientId)),
    years: years.map((year) => yearBinder(store, clientId, year)),
    rollovers: clientRollovers(store, clientId),
  };
  const masked = maskArchiveTree(unsigned) as Omit<ClientArchiveManifest, 'sha256'>;
  const manifest = { ...masked, sha256: hashManifestBody(masked) };
  verifyClientEformsArchive(manifest);
  return manifest;
}

function recordAttachment(
  store: EformsStore,
  clientId: string,
  taxYear: TaxYear | undefined,
  sha256: string,
): ClientAttachmentRef {
  const attachment: ClientAttachmentRef = {
    clientId,
    ...(taxYear !== undefined ? { taxYear } : {}),
    kind: ARCHIVE_KIND,
    relativePath: ARCHIVE_FILENAME,
    sha256,
    createdAt: new Date().toISOString(),
  };
  store.attachments.push(attachment);
  appendAudit(store, 'CLIENT_ARCHIVE_EXPORTED', clientId, `Exported client archive ${ARCHIVE_FILENAME}`);
  return attachment;
}

/** Write a masked, self-contained client binder and record its attachment reference. */
export function exportClientEformsArchive(
  store: EformsStore,
  input: ExportClientArchiveInput,
): ExportClientArchiveResult {
  const clientId = assertSafeId(input.clientId, 'clientId');
  const taxYear = input.taxYear !== undefined ? assertTaxYear(input.taxYear) : undefined;
  const root = ensureSafeDir(input.outDir);
  const outPath = assertInsideRoot(root, ARCHIVE_FILENAME);
  const manifest = buildManifest(store, clientId, taxYear);
  writeJsonAtomic(outPath, manifest);
  const fileSha = createHash('sha256').update(JSON.stringify(manifest, null, 2) + '\n').digest('hex');
  const attachment = recordAttachment(store, clientId, taxYear, fileSha);
  return { outPath, sha256: fileSha, attachment };
}

/** Recompute the on-disk archive SHA-256 for verification. */
export function hashClientArchiveFile(contents: string): string {
  return createHash('sha256').update(contents).digest('hex');
}

/** Resolve the archive path inside an output directory. */
export function clientArchivePath(outDir: string): string {
  return join(ensureSafeDir(outDir), ARCHIVE_FILENAME);
}

export { verifyClientEformsArchive, type ClientArchiveVerification } from './client-archive-verify.ts';
