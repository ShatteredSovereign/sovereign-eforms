/**
 * IRTransmissionManifest child presence and relative order checks.
 */
import type { XmlScanResult } from './iris-scan.ts';
import { MANIFEST_CHILD_ORDER } from './iris-schema.ts';
import type { IrisDiagnostic } from './iris-validate-rules.ts';

function diag(code: string, path: string, message: string): IrisDiagnostic {
  return { code, path, message };
}

function manifestChildren(scan: XmlScanResult): string[] {
  const start = scan.startTags.indexOf('IRTransmissionManifest');
  if (start < 0) return [];
  const names: string[] = [];
  for (let i = start + 1; i < scan.startTags.length; i++) {
    const name = scan.startTags[i] ?? '';
    if (name === 'IRSubmission1Grp' || name === 'IRTransmission') break;
    if (MANIFEST_CHILD_ORDER.includes(name)) names.push(name);
  }
  return names;
}

/** Check required manifest children and relative order. */
export function checkManifestOrder(scan: XmlScanResult): IrisDiagnostic[] {
  const children = manifestChildren(scan);
  const required = MANIFEST_CHILD_ORDER.filter((n) => n !== 'OriginalReceiptId' && n !== 'VendorGrp');
  const out: IrisDiagnostic[] = [];
  for (const name of required) {
    if (!children.includes(name)) out.push(diag('IRIS_MANIFEST_MISSING', `/IRTransmissionManifest/${name}`, `${name} is required`));
  }
  let last = -1;
  for (const name of children) {
    const idx = MANIFEST_CHILD_ORDER.indexOf(name);
    if (idx < last) out.push(diag('IRIS_ORDER_INVALID', `/IRTransmissionManifest/${name}`, `${name} is out of schema order`));
    last = Math.max(last, idx);
  }
  return out;
}
