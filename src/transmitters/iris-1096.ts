/**
 * Auditable Form 1096 transmittal summary / control sheet (not an IRS XML Form 1096).
 * Pub 5718: IRIS Submission Headers replace paper Form 1096; this sheet is for firm workpapers.
 * TINs are masked. CPA REVIEW ITEM.
 */
import { sumCents, type TaxYear } from '../core/index.ts';
import { maskTin, type FilingRecord, type PayerRecord } from '../domain/index.ts';
import type { IrisTransmissionTypeCd } from './iris-options.ts';
import { IRIS_FORM_TYPE_CD } from './iris-schema.ts';
import { primaryAmountCents, totalFederalWithheldCents } from './iris-sum.ts';

/** Per-form-type totals on the Form 1096 control sheet. */
export interface Form1096FormTotal {
  readonly formType: string;
  readonly formTypeCd: string;
  readonly formCount: number;
  readonly federalIncomeTaxWithheldCents: number;
  readonly amountReportedCents: number;
}

/** Form 1096 transmittal summary packaged with the IRIS XML transmission. */
export interface Form1096Summary {
  readonly contract: 'sovereign.form1096-summary.v1';
  readonly taxYear: TaxYear;
  readonly transmissionTypeCd: IrisTransmissionTypeCd;
  readonly payerCount: number;
  readonly formCount: number;
  readonly federalIncomeTaxWithheldCents: number;
  readonly amountReportedCents: number;
  readonly totalsByFormType: readonly Form1096FormTotal[];
  readonly payers: readonly { readonly payerId: string; readonly legalName: string; readonly maskedTin: string; readonly tcc: string }[];
  readonly sha256: string;
  readonly byteSize: number;
  readonly cpaReviewItem: 'CPA REVIEW ITEM';
}

/** Inputs for the Form 1096 control sheet. */
export interface Form1096BuildInput {
  readonly taxYear: TaxYear;
  readonly transmissionTypeCd: IrisTransmissionTypeCd;
  readonly payers: readonly PayerRecord[];
  readonly forms: readonly FilingRecord[];
  readonly sha256: string;
  readonly byteSize: number;
}

function totalsForType(forms: readonly FilingRecord[], formType: string): Form1096FormTotal {
  const rows = forms.filter((f) => f.payload.formType === formType);
  return {
    formType,
    formTypeCd: IRIS_FORM_TYPE_CD.get(formType) ?? formType,
    formCount: rows.length,
    federalIncomeTaxWithheldCents: totalFederalWithheldCents(rows),
    amountReportedCents: sumCents(rows.map((f) => primaryAmountCents(f.payload))),
  };
}

/** Build a masked Form 1096 control sheet from the records included in an IRIS export. */
export function buildForm1096Summary(input: Form1096BuildInput): Form1096Summary {
  const types = [...new Set(input.forms.map((f) => f.payload.formType))].sort();
  return {
    contract: 'sovereign.form1096-summary.v1',
    taxYear: input.taxYear,
    transmissionTypeCd: input.transmissionTypeCd,
    payerCount: input.payers.length,
    formCount: input.forms.length,
    federalIncomeTaxWithheldCents: totalFederalWithheldCents(input.forms),
    amountReportedCents: sumCents(input.forms.map((f) => primaryAmountCents(f.payload))),
    totalsByFormType: types.map((t) => totalsForType(input.forms, t)),
    payers: input.payers.map((p) => ({
      payerId: p.id,
      legalName: p.legalName,
      maskedTin: maskTin(p.tin, 'EIN'),
      tcc: p.irisTcc ?? '',
    })),
    sha256: input.sha256,
    byteSize: input.byteSize,
    cpaReviewItem: 'CPA REVIEW ITEM',
  };
}
