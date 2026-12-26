/**
 * Transmission-type and custom-tag checks for the Pub 5718 IRIS validator.
 */
import { firstText, textValues, type XmlScanResult } from './iris-scan.ts';
import type { IrisDiagnostic } from './iris-validate-rules.ts';

function diag(code: string, path: string, message: string): IrisDiagnostic {
  return { code, path, message };
}

function checkMixedIndicators(type: string, scan: XmlScanResult): IrisDiagnostic[] {
  const out: IrisDiagnostic[] = [];
  const corrected = textValues(scan.textNodes, 'CorrectedInd');
  if (type === 'O' && corrected.includes('1')) {
    out.push(diag('IRIS_TYPE_MIXED', '/IRTransmission', 'Original transmissions cannot contain CorrectedInd=1 records'));
  }
  if (type === 'C' && corrected.includes('0')) {
    out.push(diag('IRIS_TYPE_MIXED', '/IRTransmission', 'Correction transmissions cannot mix original records'));
  }
  if (type === 'C' && firstText(scan.textNodes, 'UniqueRecordId') === undefined) {
    out.push(diag('IRIS_PREV_ID_MISSING', 'PrevSubmittedRecRecipientGrp/UniqueRecordId', 'Correction records require UniqueRecordId'));
  }
  if (textValues(scan.textNodes, 'VoidInd').includes('1')) {
    out.push(diag('IRIS_VOID_FIXED', 'VoidInd', 'TY2026 IRIS schema fixes VoidInd to 0; file voids as zero-amount corrections'));
  }
  return out;
}

/** Check transmission type reference IDs and mixed original/correction indicators. */
export function checkTransmissionType(scan: XmlScanResult): IrisDiagnostic[] {
  const out: IrisDiagnostic[] = [];
  const type = firstText(scan.textNodes, 'TransmissionTypeCd') ?? '';
  if (type !== 'O' && type !== 'C' && type !== 'R') {
    out.push(diag('IRIS_TYPE_INVALID', '/IRTransmissionManifest/TransmissionTypeCd', 'TransmissionTypeCd must be O, C, or R'));
  }
  if ((type === 'R' || type === 'C') && firstText(scan.textNodes, 'OriginalReceiptId') === undefined) {
    out.push(diag('IRIS_RECEIPT_MISSING', '/IRTransmissionManifest/OriginalReceiptId', 'Correction and replacement transmissions require OriginalReceiptId'));
  }
  out.push(...checkMixedIndicators(type, scan));
  return out;
}

/** Reject custom non-IRS tags that this exporter previously emitted. */
export function checkCustomTags(xml: string): IrisDiagnostic[] {
  const banned = ['RecipientTIN', 'RecipientStreet', 'CFSFStateCd', 'CFSFInd', 'PayerTIN'];
  const out: IrisDiagnostic[] = [];
  for (const tag of banned) {
    if (xml.includes(`<${tag}>`) || xml.includes(`</${tag}>`)) {
      out.push(diag('IRIS_CUSTOM_TAGS', '/', `Custom non-IRS tag ${tag} is not permitted`));
    }
  }
  if (xml.includes('<Form1099NEC>') || xml.includes('<Form1098>')) {
    out.push(diag('IRIS_CUSTOM_TAGS', '/', 'Custom non-IRS form tags are not permitted'));
  }
  return out;
}
