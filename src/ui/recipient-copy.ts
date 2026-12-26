/**
 * Calibrated Copy B / Copy 2 printable HTML renderer with X/Y millimeter printer offsets.
 */
import { formatCents } from '../core/index.ts';
import {
  formatTin,
  maskTin,
  type FilingRecord,
  type Form1098Payload,
  type Form1099DivPayload,
  type Form1099IntPayload,
  type Form1099KPayload,
  type Form1099MiscPayload,
  type Form1099NecPayload,
  type Form1099RPayload,
  type FormPayload,
  type FormW2Payload,
  type PayerRecord,
  type RecipientRecord,
} from '../domain/index.ts';
import { escapeHtml } from './brand.ts';

/** Printer calibration and TIN masking options for recipient copies. */
export interface RecipientCopyOptions {
  readonly copyLabel?: 'Copy B (For Recipient)' | 'Copy 2 (To Be Filed With State Return)';
  readonly maskRecipientTin?: boolean;
  readonly offsetXMm?: number;
  readonly offsetYMm?: number;
}

const MAX_OFFSET_MM = 50;

function clampOffset(mm: number | undefined): number {
  if (mm === undefined || !Number.isFinite(mm)) return 0;
  return Math.max(-MAX_OFFSET_MM, Math.min(MAX_OFFSET_MM, mm));
}

const BOX_SUMMARIZERS: ReadonlyMap<FormPayload['formType'], (p: FormPayload) => readonly [string, string][]> = new Map([
  ['1099-NEC', (raw) => { const p = raw as Form1099NecPayload; return [['Box 1 Nonemployee Compensation', formatCents(p.nonemployeeCompCents)], ['Box 4 Federal Tax Withheld', formatCents(p.federalTaxWithheldCents)]]; }],
  ['1099-MISC', (raw) => { const p = raw as Form1099MiscPayload; return [['Box 1 Rents', formatCents(p.rentsCents)], ['Box 2 Royalties', formatCents(p.royaltiesCents)], ['Box 3 Other Income', formatCents(p.otherIncomeCents)]]; }],
  ['1099-INT', (raw) => { const p = raw as Form1099IntPayload; return [['Box 1 Interest Income', formatCents(p.interestIncomeCents)], ['Box 4 Federal Tax Withheld', formatCents(p.federalTaxWithheldCents)]]; }],
  ['1099-DIV', (raw) => { const p = raw as Form1099DivPayload; return [['Box 1a Ordinary Dividends', formatCents(p.ordinaryDividendsCents)], ['Box 1b Qualified Dividends', formatCents(p.qualifiedDividendsCents)]]; }],
  ['1099-R', (raw) => { const p = raw as Form1099RPayload; return [['Box 1 Gross Distribution', formatCents(p.grossDistributionCents)], ['Box 2a Taxable Amount', formatCents(p.taxableAmountCents)], ['Box 7 Distribution Code', p.distributionCode]]; }],
  ['1099-K', (raw) => { const p = raw as Form1099KPayload; return [['Box 1a Gross Payment Card/TPSO', formatCents(p.grossAmountCents)], ['Box 3 Transactions', String(p.transactionCount)]]; }],
  ['1098', (raw) => { const p = raw as Form1098Payload; return [['Box 1 Mortgage Interest', formatCents(p.mortgageInterestCents)], ['Box 2 Outstanding Principal', formatCents(p.outstandingPrincipalCents)]]; }],
  ['W-2', (raw) => { const p = raw as FormW2Payload; return [['Box 1 Wages, Tips, Other Comp', formatCents(p.wagesTipsOtherCents)], ['Box 2 Federal Income Tax Withheld', formatCents(p.federalIncomeTaxWithheldCents)], ['Box 3 Social Security Wages', formatCents(p.socialSecurityWagesCents)], ['Box 5 Medicare Wages', formatCents(p.medicareWagesCents)]]; }],
]);

const COPY_CSS = `@page{size:letter portrait;margin:12mm}body{font-family:ui-sans-serif,system-ui,sans-serif;color:#111;margin:0}.sheet{border:1.5px solid #111;padding:14px;max-width:185mm}.hdr{display:flex;justify-content:space-between;border-bottom:1px solid #111;padding-bottom:8px;margin-bottom:10px}.grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:12px}.box{border:1px solid #444;padding:8px;font-size:12px}table{width:100%;border-collapse:collapse;font-size:13px}td{border:1px solid #444;padding:6px 8px}td.amt{text-align:right;font-family:ui-monospace,monospace;font-weight:600}.badge{font-weight:700;text-transform:uppercase;font-size:11px}`;

/** Render a printer-calibrated Copy B or Copy 2 HTML page for a single information return. */
export function renderRecipientCopyHtml(
  form: FilingRecord,
  payer: PayerRecord,
  recipient: RecipientRecord,
  options: RecipientCopyOptions = {},
): string {
  const copyLabel = options.copyLabel ?? 'Copy B (For Recipient)';
  const shouldMask = options.maskRecipientTin ?? true;
  const xMm = clampOffset(options.offsetXMm);
  const yMm = clampOffset(options.offsetYMm);
  const recipientTin = shouldMask ? maskTin(recipient.tin, recipient.tinType) : formatTin(recipient.tin, recipient.tinType);
  const payerTin = formatTin(payer.tin, 'EIN');
  const boxes = (BOX_SUMMARIZERS.get(form.payload.formType)?.(form.payload) ?? [])
    .map(([k, v]) => `<tr><td>${escapeHtml(k)}</td><td class="amt">${escapeHtml(v)}</td></tr>`)
    .join('');
  return [
    '<!doctype html><html lang="en"><head><meta charset="utf-8">',
    `<title>${escapeHtml(form.payload.formType)} - ${escapeHtml(copyLabel)}</title>`,
    `<style>${COPY_CSS}.sheet{transform:translate(${xMm}mm, ${yMm}mm)}</style></head><body>`,
    `<div class="sheet" data-offset-x-mm="${xMm}" data-offset-y-mm="${yMm}">`,
    `<div class="hdr"><div><strong>Form ${escapeHtml(form.payload.formType)}</strong> (${form.taxYear})${form.isCorrection ? ' <span class="badge">[CORRECTED]</span>' : ''}</div><div class="badge">${escapeHtml(copyLabel)}</div></div>`,
    `<div class="grid"><div class="box"><strong>PAYER</strong><br>${escapeHtml(payer.legalName)}<br>${escapeHtml(payer.address.street)}<br>${escapeHtml(payer.address.city)}, ${escapeHtml(payer.address.state)} ${escapeHtml(payer.address.zip)}<br>TIN: ${escapeHtml(payerTin)}</div>`,
    `<div class="box"><strong>RECIPIENT</strong><br>${escapeHtml(recipient.legalName)}<br>${escapeHtml(recipient.address.street)}<br>${escapeHtml(recipient.address.city)}, ${escapeHtml(recipient.address.state)} ${escapeHtml(recipient.address.zip)}<br>TIN: ${escapeHtml(recipientTin)}</div></div>`,
    `<table>${boxes}</table></div></body></html>`,
  ].join('');
}
