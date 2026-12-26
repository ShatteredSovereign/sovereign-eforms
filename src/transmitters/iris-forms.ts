/**
 * Dispatch IRIS form-detail rendering for every currently supported 1099/1098 form.
 */
import { fail } from '../core/index.ts';
import type { FilingRecord, FormPayload, PayerRecord, RecipientRecord } from '../domain/index.ts';
import { render1098Detail, renderKDetail, renderRDetail } from './iris-forms-b.ts';
import { renderDivDetail, renderIntDetail, renderMiscDetail, renderNecDetail } from './iris-forms-a.ts';
import type { IrisRecordContext } from './iris-record.ts';

export { escapeXml } from './iris-escape.ts';

/** Extra identifiers required to emit an official IRIS form detail record. */
export interface IrisFormRenderExtras {
  readonly recordId: number;
  readonly payer: PayerRecord;
  readonly corrected: boolean;
  readonly uniqueRecordId?: string;
  readonly cfsfState?: string;
}

function renderByType(ctx: IrisRecordContext, payload: FormPayload): string {
  if (payload.formType === '1099-NEC') return renderNecDetail(ctx, payload);
  if (payload.formType === '1099-MISC') return renderMiscDetail(ctx, payload);
  if (payload.formType === '1099-INT') return renderIntDetail(ctx, payload);
  if (payload.formType === '1099-DIV') return renderDivDetail(ctx, payload);
  if (payload.formType === '1099-R') return renderRDetail(ctx, payload);
  if (payload.formType === '1099-K') return renderKDetail(ctx, payload);
  if (payload.formType === '1098') return render1098Detail(ctx, payload);
  fail('INVALID_INPUT', `Unsupported IRIS formType: ${payload.formType}`);
}

/** Render a single 1099/1098 FilingRecord as an official IRS IRIS form detail element. */
export function renderIrisFormElement(
  form: FilingRecord,
  recipient: RecipientRecord,
  extras: IrisFormRenderExtras,
): string {
  const ctx: IrisRecordContext = {
    taxYear: form.taxYear,
    recordId: extras.recordId,
    corrected: extras.corrected,
    recipient,
    form,
    ...(extras.uniqueRecordId !== undefined ? { uniqueRecordId: extras.uniqueRecordId } : {}),
    ...(extras.cfsfState !== undefined ? { cfsfState: extras.cfsfState } : {}),
  };
  return renderByType(ctx, form.payload);
}
