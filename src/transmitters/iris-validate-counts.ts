/**
 * Record-count, RecordId, and submission-header checks for IRIS XML.
 */
import { firstText, textValues, type XmlScanResult } from './iris-scan.ts';
import {
  IRIS_FORM_DETAIL_TAG,
  POSITIVE_ID_PATTERN,
  SUBMISSION_HEADER_ORDER,
} from './iris-schema.ts';
import type { IrisDiagnostic } from './iris-validate-rules.ts';

function diag(code: string, path: string, message: string): IrisDiagnostic {
  return { code, path, message };
}

function officialDetailCount(scan: XmlScanResult): number {
  const tags = new Set(IRIS_FORM_DETAIL_TAG.values());
  return scan.startTags.filter((t) => tags.has(t)).length;
}

function checkRecipientCount(scan: XmlScanResult): IrisDiagnostic[] {
  const declared = Number(firstText(scan.textNodes, 'TotalRecipientFormCnt') ?? 'NaN');
  const details = officialDetailCount(scan);
  if (Number.isSafeInteger(declared) && declared === details) return [];
  return [diag('IRIS_COUNT_MISMATCH', '/IRTransmissionManifest/TotalRecipientFormCnt', `TotalRecipientFormCnt ${String(declared)} does not equal form detail count ${details}`)];
}

function checkIssuerCount(scan: XmlScanResult): IrisDiagnostic[] {
  const issuerCnt = Number(firstText(scan.textNodes, 'TotalIssuerFormCnt') ?? 'NaN');
  const submissions = scan.startTags.filter((t) => t === 'IRSubmission1Grp').length;
  if (Number.isSafeInteger(issuerCnt) && issuerCnt >= 1 && submissions >= 1) return [];
  return [diag('IRIS_ISSUER_COUNT', '/IRTransmissionManifest/TotalIssuerFormCnt', 'TotalIssuerFormCnt must be a positive count of issuers')];
}

function checkRecordIds(scan: XmlScanResult): IrisDiagnostic[] {
  const out: IrisDiagnostic[] = [];
  for (const id of textValues(scan.textNodes, 'RecordId')) {
    if (!POSITIVE_ID_PATTERN.test(id)) out.push(diag('IRIS_RECORD_ID', 'RecordId', 'RecordId must be a positive integer of at most 8 digits'));
  }
  return out;
}

function checkHeaderOrder(scan: XmlScanResult): IrisDiagnostic[] {
  const start = scan.startTags.indexOf('IRSubmission1Header');
  if (start < 0) return [diag('IRIS_HEADER_MISSING', '/IRSubmission1Grp', 'IRSubmission1Header is required')];
  const required = SUBMISSION_HEADER_ORDER.filter((n) => n !== 'OriginalUniqueSubmissionId');
  const present = scan.startTags.slice(start + 1);
  return required.filter((name) => !present.includes(name)).map((name) => diag('IRIS_HEADER_MISSING', `/IRSubmission1Header/${name}`, `${name} is required`));
}

/** Check recipient/issuer counts, RecordId format, and required submission header children. */
export function checkRecordCounts(scan: XmlScanResult): IrisDiagnostic[] {
  return [...checkRecipientCount(scan), ...checkIssuerCount(scan), ...checkRecordIds(scan), ...checkHeaderOrder(scan)];
}
