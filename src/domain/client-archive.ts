/**
 * Portable per-client YoY binder export with masked TINs and SHA-256 checksums.
 * Full TINs are never written outside the encrypted vault.
 */
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import {
  assertInsideRoot,
  assertSafeId,
  assertTaxYear,
  ensureSafeDir,
  writeJsonAtomic,
  type TaxYear,
} from '../core/index.ts';
import { appendAudit } from './audit.ts';
import { buildClient1096Totals, buildClientW3Summaries, type Client1096Totals } from './client-archive-totals.ts';
import {
  listClientFilings,
  listClientPayers,
  listClientRecipients,
  listClientYears,
} from './client-link.ts';
import { maskTin } from './tin.ts';
import type {
  ClientAttachmentRef,
  ClientYearRolloverRecord,
  EformsStore,
  FilingRecord,
  PayerRecord,
  RecipientRecord,
  W3Summary,
} from './types.ts';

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

interface MaskedPayer {
  readonly id: string;
  readonly legalName: string;
  readonly maskedTin: string;
  readonly clientId?: string;
}

interface MaskedRecipient {
  readonly id: string;
  readonly legalName: string;
  readonly maskedTin: string;
  readonly w9Status: string;
  readonly entityType?: string;
  readonly clientId?: string;
}

interface FilingSummary {
  readonly id: string;
  readonly taxYear: TaxYear;
  readonly formType: string;
  readonly status: string;
  readonly payerId: string;
  readonly recipientId: string;
  readonly isCorrection: boolean;
}

interface YearBinder {
  readonly taxYear: TaxYear;
  readonly filings: readonly FilingSummary[];
  readonly w3: readonly W3Summary[];
  readonly form1096: Client1096Totals;
}

interface ClientArchiveManifest {
  readonly contract: typeof ARCHIVE_CONTRACT;
  readonly clientId: string;
  readonly generatedAt: string;
  readonly taxYears: readonly TaxYear[];
  readonly payers: readonly MaskedPayer[];
  readonly recipients: readonly MaskedRecipient[];
  readonly years: readonly YearBinder[];
  readonly rollovers: readonly ClientYearRolloverRecord[];
  readonly sha256: string;
}

function maskPayer(p: PayerRecord): MaskedPayer {
  return {
    id: p.id,
    legalName: p.legalName,
    maskedTin: maskTin(p.tin, 'EIN'),
    ...(p.clientId !== undefined ? { clientId: p.clientId } : {}),
  };
}

function maskRecipient(r: RecipientRecord): MaskedRecipient {
  return {
    id: r.id,
    legalName: r.legalName,
    maskedTin: maskTin(r.tin, r.tinType),
    w9Status: r.w9Status,
    ...(r.entityType !== undefined ? { entityType: r.entityType } : {}),
    ...(r.clientId !== undefined ? { clientId: r.clientId } : {}),
  };
}

function summarizeFiling(f: FilingRecord): FilingSummary {
  return {
    id: f.id,
    taxYear: f.taxYear,
    formType: f.payload.formType,
    status: f.status,
    payerId: f.payerId,
    recipientId: f.recipientId,
    isCorrection: f.isCorrection,
  };
}

function yearsForExport(store: EformsStore, clientId: string, taxYear: TaxYear | undefined): TaxYear[] {
  if (taxYear !== undefined) return [assertTaxYear(taxYear)];
  const years = listClientYears(store, clientId);
  return years.length > 0 ? years : [store.settings.taxYear];
}

function yearBinder(store: EformsStore, clientId: string, taxYear: TaxYear, payerIds: readonly string[]): YearBinder {
  const filings = listClientFilings(store, clientId, taxYear);
  return {
    taxYear,
    filings: filings.map(summarizeFiling),
    w3: buildClientW3Summaries(store, payerIds, taxYear),
    form1096: buildClient1096Totals(taxYear, filings),
  };
}

function clientRollovers(store: EformsStore, clientId: string): ClientYearRolloverRecord[] {
  return store.rollovers.filter((r) => r.clientId === undefined || r.clientId === clientId);
}

function hashManifestBody(body: Omit<ClientArchiveManifest, 'sha256'>): string {
  return createHash('sha256').update(JSON.stringify(body)).digest('hex');
}

function buildManifest(store: EformsStore, clientId: string, taxYear: TaxYear | undefined): ClientArchiveManifest {
  const payers = listClientPayers(store, clientId);
  const years = yearsForExport(store, clientId, taxYear);
  const body: Omit<ClientArchiveManifest, 'sha256'> = {
    contract: ARCHIVE_CONTRACT,
    clientId,
    generatedAt: new Date().toISOString(),
    taxYears: years,
    payers: payers.map(maskPayer),
    recipients: listClientRecipients(store, clientId).map(maskRecipient),
    years: years.map((year) => yearBinder(store, clientId, year, payers.map((p) => p.id))),
    rollovers: clientRollovers(store, clientId),
  };
  return { ...body, sha256: hashManifestBody(body) };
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
