/**
 * Pub 5718 identity checks for namespace, root, TCC, UTID, and year-pinned schema version.
 * Raw TINs are masked to last-4 in every diagnostic message.
 */
import { firstText, type XmlScanResult } from './iris-scan.ts';
import {
  IRIS_NS,
  IRS_COMMON_NS,
  irisSchemaPinForYear,
  TCC_PATTERN,
  UTID_PATTERN,
} from './iris-schema.ts';
import { TAX_YEAR_2025, TAX_YEAR_2026 } from '../core/index.ts';
import { utidMatchesTcc } from './iris-ids.ts';

/** Stable IRIS validator diagnostic (FM-003). */
export interface IrisDiagnostic {
  readonly code: string;
  readonly path: string;
  readonly message: string;
}

function diag(code: string, path: string, message: string): IrisDiagnostic {
  return { code, path, message };
}

function checkSchemaPin(scan: XmlScanResult): IrisDiagnostic[] {
  const yearRaw = firstText(scan.textNodes, 'TaxYr') ?? '';
  const year = Number(yearRaw);
  if (year !== TAX_YEAR_2025 && year !== TAX_YEAR_2026) {
    return [diag('IRIS_SCHEMA_YEAR', '/IRTransmissionManifest/TaxYr', 'TaxYr must be 2025 or 2026')];
  }
  const expected = irisSchemaPinForYear(year).schemaVersionNum;
  const actual = firstText(scan.textNodes, 'SchemaVersionNum') ?? '';
  if (actual !== expected) {
    return [diag('IRIS_SCHEMA_VERSION', '/IRTransmissionManifest/SchemaVersionNum', `SchemaVersionNum must be ${expected} for TaxYr ${year}`)];
  }
  return [];
}

function checkTccAndUtid(scan: XmlScanResult): IrisDiagnostic[] {
  const out: IrisDiagnostic[] = [];
  const tcc = firstText(scan.textNodes, 'TransmitterControlCd') ?? '';
  if (!TCC_PATTERN.test(tcc)) {
    out.push(diag('IRIS_TCC_INVALID', '/IRTransmissionManifest/TransmitterGrp/TransmitterControlCd', 'TCC must be 5 alphanumeric characters'));
  }
  const utid = firstText(scan.textNodes, 'UniqueTransmissionId') ?? '';
  if (!UTID_PATTERN.test(utid) || (TCC_PATTERN.test(tcc) && !utidMatchesTcc(utid, tcc))) {
    out.push(diag('IRIS_UTID_INVALID', '/IRTransmissionManifest/UniqueTransmissionId', 'UniqueTransmissionId must match UUID:IRIS:TCC::A and embed the TCC'));
  }
  return out;
}

/** Check namespace, root, and required manifest identifiers. */
export function checkManifestIdentity(xml: string, scan: XmlScanResult): IrisDiagnostic[] {
  const out: IrisDiagnostic[] = [];
  if (!xml.includes(`xmlns="${IRIS_NS}"`)) {
    out.push(diag('IRIS_NS_MISSING', '/IRTransmission', `Root must declare xmlns="${IRIS_NS}"`));
  }
  if (xml.includes('xmlns:irs=') && !xml.includes(`xmlns:irs="${IRS_COMMON_NS}"`)) {
    out.push(diag('IRIS_NS_MISSING', '/IRTransmission', `xmlns:irs must be ${IRS_COMMON_NS}`));
  }
  if (scan.rootOpen !== 'IRTransmission' && scan.startTags[1] !== 'IRTransmission') {
    out.push(diag('IRIS_ROOT_INVALID', '/', 'Root element must be IRTransmission'));
  }
  out.push(...checkTccAndUtid(scan), ...checkSchemaPin(scan));
  return out;
}
