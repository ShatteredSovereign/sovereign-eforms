/**
 * XML form body builders for IRS IRIS 1099-NEC/MISC/INT/DIV/R/K and 1098 records.
 */
import { formatCentsDecimal, stripBidiAndControl } from '../core/index.ts';
import type {
  FilingRecord,
  Form1098Payload,
  Form1099DivPayload,
  Form1099IntPayload,
  Form1099KPayload,
  Form1099MiscPayload,
  Form1099NecPayload,
  Form1099RPayload,
  RecipientRecord,
} from '../domain/index.ts';

/** Escape XML special characters after stripping bidi/control characters (FM-012). */
export function escapeXml(raw: string): string {
  return stripBidiAndControl(raw)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function tag(name: string, value: string): string {
  return `<${name}>${escapeXml(value)}</${name}>`;
}

function amtTag(name: string, cents: number): string {
  return `<${name}>${formatCentsDecimal(cents)}</${name}>`;
}

function recipientHeaderXml(form: FilingRecord, rec: RecipientRecord): string {
  return [
    tag('RecordId', form.id),
    tag('CorrectedInd', form.isCorrection ? '1' : '0'),
    tag('RecipientTIN', rec.tin),
    tag('RecipientTINType', rec.tinType),
    tag('RecipientName', rec.legalName),
    tag('RecipientStreet', rec.address.street),
    tag('RecipientCity', rec.address.city),
    tag('RecipientState', rec.address.state),
    tag('RecipientZIP', rec.address.zip),
  ].join('');
}

function stateTailXml(stateCode: string | undefined, stateTaxCents: number | undefined, cfsfCode: string | undefined): string {
  const parts: string[] = [];
  if (stateCode !== undefined) parts.push(tag('StateAbbreviationCd', stateCode));
  if (stateTaxCents !== undefined) parts.push(amtTag('StateTaxWithheldAmt', stateTaxCents));
  if (cfsfCode !== undefined) parts.push(tag('CFSFStateCd', cfsfCode));
  return parts.join('');
}

function renderNec(form: FilingRecord, rec: RecipientRecord, p: Form1099NecPayload, cfsfCode?: string): string {
  return `<Form1099NEC>${recipientHeaderXml(form, rec)}${amtTag('NonemployeeCompAmt', p.nonemployeeCompCents)}${amtTag('FederalIncomeTaxWithheldAmt', p.federalTaxWithheldCents)}${stateTailXml(p.stateCode, p.stateTaxWithheldCents, cfsfCode)}</Form1099NEC>`;
}

function renderMisc(form: FilingRecord, rec: RecipientRecord, p: Form1099MiscPayload, cfsfCode?: string): string {
  return `<Form1099MISC>${recipientHeaderXml(form, rec)}${amtTag('RentsAmt', p.rentsCents)}${amtTag('RoyaltiesAmt', p.royaltiesCents)}${amtTag('OtherIncomeAmt', p.otherIncomeCents)}${amtTag('MedicalHealthAmt', p.medicalHealthCents)}${amtTag('GrossAttorneyAmt', p.grossAttorneyCents)}${amtTag('FederalIncomeTaxWithheldAmt', p.federalTaxWithheldCents)}${stateTailXml(p.stateCode, p.stateTaxWithheldCents, cfsfCode)}</Form1099MISC>`;
}

function renderInt(form: FilingRecord, rec: RecipientRecord, p: Form1099IntPayload, cfsfCode?: string): string {
  return `<Form1099INT>${recipientHeaderXml(form, rec)}${amtTag('InterestIncomeAmt', p.interestIncomeCents)}${amtTag('EarlyWithdrawalPenaltyAmt', p.earlyWithdrawalPenaltyCents)}${amtTag('FederalIncomeTaxWithheldAmt', p.federalTaxWithheldCents)}${amtTag('TaxExemptInterestAmt', p.taxExemptInterestCents)}${stateTailXml(p.stateCode, p.stateTaxWithheldCents, cfsfCode)}</Form1099INT>`;
}

function renderDiv(form: FilingRecord, rec: RecipientRecord, p: Form1099DivPayload, cfsfCode?: string): string {
  return `<Form1099DIV>${recipientHeaderXml(form, rec)}${amtTag('OrdinaryDividendsAmt', p.ordinaryDividendsCents)}${amtTag('QualifiedDividendsAmt', p.qualifiedDividendsCents)}${amtTag('TotalCapitalGainAmt', p.totalCapitalGainCents)}${amtTag('FederalIncomeTaxWithheldAmt', p.federalTaxWithheldCents)}${stateTailXml(p.stateCode, p.stateTaxWithheldCents, cfsfCode)}</Form1099DIV>`;
}

function renderR(form: FilingRecord, rec: RecipientRecord, p: Form1099RPayload, cfsfCode?: string): string {
  return `<Form1099R>${recipientHeaderXml(form, rec)}${amtTag('GrossDistributionAmt', p.grossDistributionCents)}${amtTag('TaxableAmt', p.taxableAmountCents)}${amtTag('FederalIncomeTaxWithheldAmt', p.federalTaxWithheldCents)}${tag('DistributionCd', p.distributionCode)}${tag('IRASEPSIMPLEInd', p.iraSepSimple ? '1' : '0')}${stateTailXml(p.stateCode, p.stateTaxWithheldCents, cfsfCode)}</Form1099R>`;
}

function renderK(form: FilingRecord, rec: RecipientRecord, p: Form1099KPayload, cfsfCode?: string): string {
  return `<Form1099K>${recipientHeaderXml(form, rec)}${amtTag('GrossAmt', p.grossAmountCents)}${amtTag('CardNotPresentAmt', p.cardNotPresentCents)}${tag('PaymentTransactionCnt', String(p.transactionCount))}${amtTag('FederalIncomeTaxWithheldAmt', p.federalTaxWithheldCents)}${stateTailXml(p.stateCode, p.stateTaxWithheldCents, cfsfCode)}</Form1099K>`;
}

function render1098(form: FilingRecord, rec: RecipientRecord, p: Form1098Payload): string {
  return `<Form1098>${recipientHeaderXml(form, rec)}${amtTag('MortgageInterestAmt', p.mortgageInterestCents)}${amtTag('OutstandingPrincipalAmt', p.outstandingPrincipalCents)}${amtTag('MortgageInsuranceAmt', p.mortgageInsuranceCents)}${amtTag('PointsPaidAmt', p.pointsPaidCents)}${amtTag('PropertyTaxAmt', p.propertyTaxCents)}</Form1098>`;
}

type IrisFormRenderer = (form: FilingRecord, rec: RecipientRecord, cfsfCode?: string) => string;

const IRIS_RENDERERS: ReadonlyMap<FilingRecord['payload']['formType'], IrisFormRenderer> = new Map([
  ['1099-NEC', (f, r, c) => renderNec(f, r, f.payload as Form1099NecPayload, c)],
  ['1099-MISC', (f, r, c) => renderMisc(f, r, f.payload as Form1099MiscPayload, c)],
  ['1099-INT', (f, r, c) => renderInt(f, r, f.payload as Form1099IntPayload, c)],
  ['1099-DIV', (f, r, c) => renderDiv(f, r, f.payload as Form1099DivPayload, c)],
  ['1099-R', (f, r, c) => renderR(f, r, f.payload as Form1099RPayload, c)],
  ['1099-K', (f, r, c) => renderK(f, r, f.payload as Form1099KPayload, c)],
  ['1098', (f, r) => render1098(f, r, f.payload as Form1098Payload)],
]);

/** Render a single 1099 or 1098 FilingRecord as an IRS IRIS XML element. */
export function renderIrisFormElement(
  form: FilingRecord,
  recipient: RecipientRecord,
  cfsfCode?: string,
): string {
  const renderer = IRIS_RENDERERS.get(form.payload.formType);
  if (renderer === undefined) {
    throw new Error(`Unsupported IRIS formType: ${form.payload.formType}`);
  }
  return renderer(form, recipient, cfsfCode);
}
