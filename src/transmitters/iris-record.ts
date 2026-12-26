/**
 * Shared IRIS form-record header: TaxYr, RecordId, CFSFElectionStateCd, VoidInd, CorrectedInd.
 * TY2026 schema order places CF/SF election before VoidInd. VoidInd is fixed to 0;
 * voids are filed as zero-amount corrections. CPA REVIEW ITEM.
 */
import type { FilingRecord, RecipientRecord } from '../domain/index.ts';
import { xmlInd, xmlTag } from './iris-escape.ts';
import { renderRecipientDetail } from './iris-party.ts';

/** Context for rendering one IRIS information-return record. */
export interface IrisRecordContext {
  readonly taxYear: number;
  readonly recordId: number;
  readonly corrected: boolean;
  readonly uniqueRecordId?: string;
  readonly cfsfState?: string;
  readonly recipient: RecipientRecord;
  readonly form: FilingRecord;
}

function prevSubmittedGrp(uniqueRecordId: string): string {
  return [
    '<PrevSubmittedRecRecipientGrp>',
    xmlInd('OtherIntakeSystemInd', false),
    xmlTag('UniqueRecordId', uniqueRecordId),
    '</PrevSubmittedRecRecipientGrp>',
  ].join('');
}

/** Render the common leading elements of every Form1099*Detail / Form1098Detail. */
export function renderRecordLead(ctx: IrisRecordContext): string {
  const cfsf = ctx.cfsfState !== undefined ? xmlTag('CFSFElectionStateCd', ctx.cfsfState) : '';
  const prev = ctx.corrected && ctx.uniqueRecordId !== undefined ? prevSubmittedGrp(ctx.uniqueRecordId) : '';
  const account = ctx.recipient.accountNumber !== undefined ? xmlTag('RecipientAccountNum', ctx.recipient.accountNumber) : '';
  return [
    xmlTag('TaxYr', String(ctx.taxYear)),
    xmlTag('RecordId', String(ctx.recordId)),
    cfsf,
    xmlInd('VoidInd', false),
    xmlInd('CorrectedInd', ctx.corrected),
    prev,
    renderRecipientDetail(ctx.recipient),
    account,
  ].join('');
}
