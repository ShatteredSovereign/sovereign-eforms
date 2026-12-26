/**
 * Hash, size-limit, validate, and summarize a generated IRIS transmission.
 */
import { createHash } from 'node:crypto';
import { fail, type TaxYear } from '../core/index.ts';
import type { FilingRecord, PayerRecord } from '../domain/index.ts';
import { buildForm1096Summary, type Form1096Summary } from './iris-1096.ts';
import { mapRequire } from './iris-lookup.ts';
import type { ResolvedIrisOptions } from './iris-options.ts';
import { irisSchemaPinForYear, MAX_TRANSMISSION_BYTES } from './iris-schema.ts';
import { validateIrisXml } from './iris-validate.ts';

export type { Form1096Summary };

/** SHA-256 verification manifest emitted alongside IRS IRIS XML. */
export interface IrisExportManifest {
  readonly contract: 'sovereign.iris-manifest.v2';
  readonly schemaPackage: string;
  readonly schemaVersionNum: string;
  readonly taxYear: TaxYear;
  readonly transmissionTypeCd: string;
  readonly testCd: string;
  readonly uniqueTransmissionId: string;
  readonly payerCount: number;
  readonly formCount: number;
  readonly skippedNonReportableCount: number;
  readonly cfsfStates: readonly string[];
  readonly sha256: string;
  readonly byteSize: number;
  readonly cpaReviewItem: 'CPA REVIEW ITEM';
}

interface FinishInput {
  readonly xml: string;
  readonly taxYear: TaxYear;
  readonly resolved: ResolvedIrisOptions;
  readonly utid: string;
  readonly forms: readonly FilingRecord[];
  readonly payers: ReadonlyMap<string, PayerRecord>;
  readonly cfsfStates: Set<string>;
  readonly skippedNonReportableCount: number;
}

function usedPayers(forms: readonly FilingRecord[], payers: ReadonlyMap<string, PayerRecord>): PayerRecord[] {
  return [...new Set(forms.map((f) => f.payerId))].sort().map((id) => mapRequire(payers, id, 'payerId'));
}

function buildManifest(input: FinishInput, sha256: string, byteSize: number, payerCount: number): IrisExportManifest {
  return {
    contract: 'sovereign.iris-manifest.v2',
    schemaPackage: irisSchemaPinForYear(input.taxYear).schemaPackage,
    schemaVersionNum: irisSchemaPinForYear(input.taxYear).schemaVersionNum,
    taxYear: input.taxYear,
    transmissionTypeCd: input.resolved.transmissionTypeCd,
    testCd: input.resolved.testCd,
    uniqueTransmissionId: input.utid,
    payerCount,
    formCount: input.forms.length,
    skippedNonReportableCount: input.skippedNonReportableCount,
    cfsfStates: [...input.cfsfStates].sort(),
    sha256,
    byteSize,
    cpaReviewItem: 'CPA REVIEW ITEM',
  };
}

function assertGeneratedXml(xml: string, sha256: string): void {
  if (Buffer.byteLength(xml, 'utf8') > MAX_TRANSMISSION_BYTES) {
    fail('INVALID_INPUT', 'IRIS transmission exceeds the 100 MB Pub 5718 limit');
  }
  const report = validateIrisXml(xml, sha256);
  if (!report.ok) fail('INVARIANT_VIOLATION', `Generated IRIS XML failed local validation: ${report.diagnostics[0]?.code ?? 'IRIS_INVALID'}`);
}

/** Hash, validate, and attach Form 1096 summary to generated IRIS XML. */
export function finishIrisExport(input: FinishInput): { manifest: IrisExportManifest; form1096: Form1096Summary } {
  const sha256 = createHash('sha256').update(input.xml, 'utf8').digest('hex');
  const byteSize = Buffer.byteLength(input.xml, 'utf8');
  assertGeneratedXml(input.xml, sha256);
  const payers = usedPayers(input.forms, input.payers);
  return {
    manifest: buildManifest(input, sha256, byteSize, payers.length),
    form1096: buildForm1096Summary({
      taxYear: input.taxYear,
      transmissionTypeCd: input.resolved.transmissionTypeCd,
      payers,
      forms: input.forms,
      sha256,
      byteSize,
    }),
  };
}
