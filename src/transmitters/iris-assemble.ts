/**
 * Assemble Pub 5718 IRTransmission XML from grouped IRIS submissions.
 */
import type { FilingRecord, PayerRecord, RecipientRecord } from '../domain/index.ts';
import { renderIrisFormElement } from './iris-forms.ts';
import type { IrisSubmissionBucket } from './iris-group.ts';
import { renderManifest, renderSubmissionHeader } from './iris-header.ts';
import { mapRequire } from './iris-lookup.ts';
import { zeroFormPayload } from './iris-payload.ts';
import type { ResolvedIrisOptions } from './iris-options.ts';
import { uniqueRecordIdFor } from './iris-select-forms.ts';
import { cfsfElectionState } from './iris-state.ts';
import { IRIS_NS } from './iris-schema.ts';

/** Shared render context for one IRIS transmission. */
export interface IrisRenderCtx {
  readonly resolved: ResolvedIrisOptions;
  readonly recipients: ReadonlyMap<string, RecipientRecord>;
  readonly payers: ReadonlyMap<string, PayerRecord>;
  readonly cfsfStates: Set<string>;
}

function applyZero(form: FilingRecord, resolved: ResolvedIrisOptions): FilingRecord {
  if (!resolved.zeroAmounts && form.status !== 'void') return form;
  return { ...form, payload: zeroFormPayload(form.payload) };
}

function renderOneRecord(form: FilingRecord, recordId: number, payer: PayerRecord, ctx: IrisRenderCtx): string {
  const rec = mapRequire(ctx.recipients, form.recipientId, 'recipientId');
  const state = cfsfElectionState(payer, form);
  if (state !== undefined) ctx.cfsfStates.add(state);
  const unique = uniqueRecordIdFor(form, ctx.resolved);
  const corrected = ctx.resolved.transmissionTypeCd === 'C';
  return renderIrisFormElement(form, rec, {
    recordId,
    payer,
    corrected,
    ...(unique !== undefined ? { uniqueRecordId: unique } : {}),
    ...(state !== undefined ? { cfsfState: state } : {}),
  });
}

function renderBucket(bucket: IrisSubmissionBucket, submissionId: number, ctx: IrisRenderCtx): string {
  const payer = mapRequire(ctx.payers, bucket.payerId, 'payerId');
  const prepared = bucket.forms.map((f) => applyZero(f, ctx.resolved));
  const details = prepared.map((form, idx) => renderOneRecord(form, idx + 1, payer, ctx));
  const cfsf = prepared.some((form) => cfsfElectionState(payer, form) !== undefined);
  const origSub = ctx.resolved.originalUniqueSubmissionIds.get(String(submissionId));
  const header = renderSubmissionHeader({
    submissionId,
    taxYear: ctx.resolved.taxYear,
    payer,
    formTypeCd: bucket.formTypeCd,
    forms: prepared,
    cfsf,
    ...(origSub !== undefined ? { originalUniqueSubmissionId: origSub } : {}),
  });
  return `<IRSubmission1Grp>${header}<IRSubmission1Detail>${details.join('')}</IRSubmission1Detail></IRSubmission1Grp>`;
}

/** Inputs required to emit a complete IRTransmission document. */
export interface IrisAssembleInput {
  readonly resolved: ResolvedIrisOptions;
  readonly transmitter: PayerRecord;
  readonly tcc: string;
  readonly phone: string;
  readonly utid: string;
  readonly buckets: readonly IrisSubmissionBucket[];
  readonly forms: readonly FilingRecord[];
  readonly ctx: IrisRenderCtx;
}

/** Render the official namespaced IRTransmission envelope. */
export function assembleIrisXml(parts: IrisAssembleInput): string {
  const submissions = parts.buckets.map((b, i) => renderBucket(b, i + 1, parts.ctx));
  const issuerCount = new Set(parts.forms.map((f) => f.payerId)).size;
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<IRTransmission xmlns="${IRIS_NS}">`,
    renderManifest({
      resolved: parts.resolved,
      transmitter: parts.transmitter,
      tcc: parts.tcc,
      phone: parts.phone,
      uniqueTransmissionId: parts.utid,
      issuerCount,
      recipientCount: parts.forms.length,
    }),
    submissions.join(''),
    '</IRTransmission>',
  ].join('\n') + '\n';
}
