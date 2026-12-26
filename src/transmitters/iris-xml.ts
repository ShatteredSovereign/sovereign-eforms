/**
 * Deterministic IRS IRIS XML exporter with fail-closed preflight gate,
 * Combined Federal/State Filing (CF/SF) indicators, and SHA-256 manifest.
 * Zero network calls; ready for IRS IRIS portal/A2A upload with a free TCC.
 */
import { createHash } from 'node:crypto';
import { fail, type TaxYear } from '../core/index.ts';
import {
  assertPreflightPassed,
  getActiveForms,
  getCfsfStateNumericCode,
  runPreflight,
  type EformsStore,
  type FilingRecord,
  type PayerRecord,
  type RecipientRecord,
} from '../domain/index.ts';
import { escapeXml, renderIrisFormElement } from './iris-forms.ts';

/** SHA-256 verification manifest emitted alongside IRS IRIS XML. */
export interface IrisExportManifest {
  readonly contract: 'sovereign.iris-manifest.v1';
  readonly taxYear: TaxYear;
  readonly payerCount: number;
  readonly formCount: number;
  readonly cfsfStates: readonly string[];
  readonly sha256: string;
}

/** Result of deterministic IRS IRIS XML export. */
export interface IrisExportResult {
  readonly xml: string;
  readonly manifest: IrisExportManifest;
}

function getFormStateCode(form: FilingRecord): string | undefined {
  const p = form.payload;
  return 'stateCode' in p ? p.stateCode : undefined;
}

function resolveCfsfCode(payer: PayerRecord, form: FilingRecord, cfsfStates: Set<string>): string | undefined {
  if (!payer.cfsfEnabled) return undefined;
  const st = getFormStateCode(form);
  const code = getCfsfStateNumericCode(st);
  if (code !== undefined && st !== undefined) cfsfStates.add(st);
  return code;
}

function renderPayerSubmission(
  payer: PayerRecord,
  forms: readonly FilingRecord[],
  recipients: ReadonlyMap<string, RecipientRecord>,
  cfsfStates: Set<string>,
): string {
  const formNodes: string[] = [];
  for (const form of forms) {
    const rec = recipients.get(form.recipientId);
    if (rec === undefined) fail('NOT_FOUND', `Recipient not found: ${form.recipientId}`);
    formNodes.push(renderIrisFormElement(form, rec, resolveCfsfCode(payer, form, cfsfStates)));
  }
  const cfsfInd = payer.cfsfEnabled && cfsfStates.size > 0 ? '1' : '0';
  return [
    '<Submission>',
    `<PayerTIN>${escapeXml(payer.tin)}</PayerTIN>`,
    `<PayerName>${escapeXml(payer.legalName)}</PayerName>`,
    `<TransmitterControlCd>${escapeXml(payer.irisTcc ?? '')}</TransmitterControlCd>`,
    `<CFSFInd>${cfsfInd}</CFSFInd>`,
    `<FormRecords>${formNodes.join('')}</FormRecords>`,
    '</Submission>',
  ].join('');
}

/** Export all active 1099/1098 returns for taxYear to deterministic IRS IRIS XML. */
export function exportIrisXml(store: EformsStore, taxYear: TaxYear): IrisExportResult {
  const report = runPreflight(store, taxYear, 'iris');
  assertPreflightPassed(report);

  const forms = getActiveForms(store, taxYear, 'iris').sort((a, b) => a.id.localeCompare(b.id));
  const recipients = new Map(store.recipients.map((r) => [r.id, r]));
  const payersById = new Map(store.payers.map((p) => [p.id, p]));
  const grouped = new Map<string, FilingRecord[]>();

  for (const form of forms) {
    const list = grouped.get(form.payerId) ?? [];
    list.push(form);
    grouped.set(form.payerId, list);
  }

  const cfsfStates = new Set<string>();
  const submissions: string[] = [];
  for (const payerId of [...grouped.keys()].sort()) {
    const payer = payersById.get(payerId);
    const payerForms = grouped.get(payerId) ?? [];
    if (payer === undefined) fail('NOT_FOUND', `Payer not found: ${payerId}`);
    submissions.push(renderPayerSubmission(payer, payerForms, recipients, cfsfStates));
  }

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<IRTransmission schemaVersion="2026v1" taxYear="${taxYear}">`,
    `<RecordCnt>${forms.length}</RecordCnt>`,
    submissions.join(''),
    '</IRTransmission>',
  ].join('\n') + '\n';

  const sha256 = createHash('sha256').update(xml, 'utf8').digest('hex');
  return {
    xml,
    manifest: {
      contract: 'sovereign.iris-manifest.v1',
      taxYear,
      payerCount: submissions.length,
      formCount: forms.length,
      cfsfStates: [...cfsfStates].sort(),
      sha256,
    },
  };
}
