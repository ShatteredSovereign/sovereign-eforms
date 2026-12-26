/**
 * Fail-closed Pub 5718 structural validator for generated or supplied IRIS XML.
 * Returns machine-readable diagnostics with stable reason codes (FM-003).
 * This is not a substitute for IRS XSD validation or live ATS upload. CPA REVIEW ITEM.
 */
import { createHash } from 'node:crypto';
import { fail } from '../core/index.ts';
import { scanIrisXml } from './iris-scan.ts';
import { checkRecordCounts } from './iris-validate-counts.ts';
import { checkCustomTags, checkTransmissionType } from './iris-validate-flow.ts';
import { checkManifestOrder } from './iris-validate-order.ts';
import { checkManifestIdentity, type IrisDiagnostic } from './iris-validate-rules.ts';
import { checkTinsAndAmounts } from './iris-validate-values.ts';

const XXE_PATTERN = /<!DOCTYPE|<!ENTITY|SYSTEM\s+|PUBLIC\s+/i;

/** Result of local IRIS XML structural validation. */
export interface IrisValidationReport {
  readonly ok: boolean;
  readonly sha256: string;
  readonly byteSize: number;
  readonly diagnostics: readonly IrisDiagnostic[];
}

function hostileDiagnostics(xml: string): IrisDiagnostic[] {
  const out: IrisDiagnostic[] = [];
  if (XXE_PATTERN.test(xml)) {
    out.push({ code: 'IRIS_XXE_REJECTED', path: '/', message: 'XML contains a prohibited DTD or entity declaration' });
  }
  const scan = scanIrisXml(xml);
  if (scan.hasIllegalChars) {
    out.push({ code: 'IRIS_CTRL_CHAR', path: '/', message: 'XML contains illegal control characters' });
  }
  if (!scan.wellFormed) {
    out.push({ code: 'IRIS_XML_MALFORMED', path: '/', message: 'XML is not a well-formed IRTransmission document' });
  }
  out.push(...checkCustomTags(xml));
  return out;
}

/** Validate generated or supplied IRIS A2A XML against Pub 5718 structural rules. */
export function validateIrisXml(xml: string, expectedSha256?: string): IrisValidationReport {
  const sha256 = createHash('sha256').update(xml, 'utf8').digest('hex');
  const diagnostics = [...hostileDiagnostics(xml)];
  if (diagnostics.length === 0) {
    const scan = scanIrisXml(xml);
    diagnostics.push(
      ...checkManifestIdentity(xml, scan),
      ...checkManifestOrder(scan),
      ...checkTinsAndAmounts(scan),
      ...checkRecordCounts(scan),
      ...checkTransmissionType(scan),
    );
  }
  if (expectedSha256 !== undefined && expectedSha256 !== sha256) {
    diagnostics.push({ code: 'IRIS_CHECKSUM_MISMATCH', path: '/', message: 'SHA-256 does not match the transmission bytes' });
  }
  return { ok: diagnostics.length === 0, sha256, byteSize: Buffer.byteLength(xml, 'utf8'), diagnostics };
}

/** Assert that IRIS XML passes local structural validation. */
export function assertIrisXmlValid(xml: string, expectedSha256?: string): IrisValidationReport {
  const report = validateIrisXml(xml, expectedSha256);
  if (!report.ok) {
    const first = report.diagnostics[0];
    fail('INVALID_INPUT', `${first?.code ?? 'IRIS_INVALID'}: ${first?.message ?? 'validation failed'}`);
  }
  return report;
}
