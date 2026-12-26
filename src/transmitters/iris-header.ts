/**
 * IRTransmissionManifest and IRSubmission1Header renderers (Pub 5718 / TY2026 XSD).
 */
import type { TaxYear } from '../core/index.ts';
import type { FilingRecord, PayerRecord } from '../domain/index.ts';
import { xmlInd, xmlTag } from './iris-escape.ts';
import { renderIssuerDetail, renderTransmitterGrp } from './iris-party.ts';
import type { ResolvedIrisOptions } from './iris-options.ts';
import { irisSchemaPinForYear } from './iris-schema.ts';
import { renderSubmissionTotals } from './iris-totals.ts';

/** Inputs required to render IRTransmissionManifest. */
export interface ManifestRenderInput {
  readonly resolved: ResolvedIrisOptions;
  readonly transmitter: PayerRecord;
  readonly tcc: string;
  readonly phone: string;
  readonly uniqueTransmissionId: string;
  readonly issuerCount: number;
  readonly recipientCount: number;
}

/** Render IRTransmissionManifest in TY2026 XSD child order. */
export function renderManifest(input: ManifestRenderInput): string {
  const r = input.resolved;
  const original = r.originalReceiptId !== undefined ? xmlTag('OriginalReceiptId', r.originalReceiptId) : '';
  return [
    '<IRTransmissionManifest>',
    xmlTag('SchemaVersionNum', irisSchemaPinForYear(r.taxYear).schemaVersionNum),
    xmlTag('UniqueTransmissionId', input.uniqueTransmissionId),
    xmlTag('TaxYr', String(r.taxYear)),
    xmlInd('PriorYearDataInd', r.priorYearDataInd),
    xmlTag('TransmissionTypeCd', r.transmissionTypeCd),
    xmlTag('TestCd', r.testCd),
    original,
    renderTransmitterGrp(input.transmitter, input.tcc, input.phone),
    xmlTag('VendorCd', 'I'),
    xmlTag('SoftwareId', r.softwareId),
    xmlTag('TotalIssuerFormCnt', String(input.issuerCount)),
    xmlTag('TotalRecipientFormCnt', String(input.recipientCount)),
    xmlInd('PaperSubmissionInd', false),
    xmlTag('MediaSourceCd', 'M'),
    xmlTag('SubmissionChannelCd', 'A2A'),
    '</IRTransmissionManifest>',
  ].join('');
}

/** Inputs required to render IRSubmission1Header. */
export interface SubmissionHeaderInput {
  readonly submissionId: number;
  readonly taxYear: TaxYear;
  readonly payer: PayerRecord;
  readonly formTypeCd: string;
  readonly forms: readonly FilingRecord[];
  readonly cfsf: boolean;
  readonly originalUniqueSubmissionId?: string;
}

/** Render IRSubmission1Header including Form 1096-equivalent control totals. */
export function renderSubmissionHeader(input: SubmissionHeaderInput): string {
  const orig = input.originalUniqueSubmissionId !== undefined
    ? xmlTag('OriginalUniqueSubmissionId', input.originalUniqueSubmissionId)
    : '';
  return [
    '<IRSubmission1Header>',
    xmlTag('SubmissionId', String(input.submissionId)),
    orig,
    xmlTag('TaxYr', String(input.taxYear)),
    renderIssuerDetail(input.payer),
    xmlTag('FormTypeCd', input.formTypeCd),
    xmlTag('ParentFormTypeCd', '1096'),
    xmlInd('CFSFElectionInd', input.cfsf),
    xmlTag('TotalReportedRcpntFormCnt', String(input.forms.length)),
    renderSubmissionTotals(input.formTypeCd, input.forms, input.payer),
    '</IRSubmission1Header>',
  ].join('');
}
