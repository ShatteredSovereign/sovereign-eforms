/**
 * Formula-injection-safe CSV importer for QuickBooks/Sage 1099-NEC & W-2 client exports.
 */
import { fail, parseCsv, parseMoneyToCents, type TaxYear } from '../core/index.ts';
import {
  recordForm,
  upsertRecipient,
  type EformsStore,
  type Form1099NecPayload,
  type FormW2Payload,
  type TinType,
  type W9Status,
} from '../domain/index.ts';

/** Summary returned after CSV import. */
export interface CsvImportSummary {
  readonly recipientsImported: number;
  readonly formsImported: number;
}

function buildHeaderIndex(header: readonly string[]): ReadonlyMap<string, number> {
  const map = new Map<string, number>();
  for (let i = 0; i < header.length; i++) {
    map.set((header[i] ?? '').trim().toLowerCase(), i);
  }
  return map;
}

function cell(row: readonly string[], idx: ReadonlyMap<string, number>, key: string): string {
  const pos = idx.get(key);
  return pos === undefined ? '' : (row[pos] ?? '').trim();
}

function moneyCell(row: readonly string[], idx: ReadonlyMap<string, number>, key: string, fallbackKey?: string): number {
  const primary = cell(row, idx, key);
  if (primary.length > 0) return parseMoneyToCents(primary);
  const secondary = fallbackKey !== undefined ? cell(row, idx, fallbackKey) : '';
  return parseMoneyToCents(secondary.length > 0 ? secondary : '0');
}

function parseTinType(raw: string): TinType {
  const up = raw.toUpperCase();
  return up === 'EIN' || up === 'SSN' || up === 'ITIN' ? up : 'SSN';
}

function parseW9Status(raw: string): W9Status {
  const low = raw.toLowerCase();
  return low === 'verified' || low === 'pending' || low === 'missing' || low === 'tin_mismatch' ? low : 'pending';
}

function buildW2Payload(row: readonly string[], idx: ReadonlyMap<string, number>): FormW2Payload {
  const wages = moneyCell(row, idx, 'wages');
  const stateCode = cell(row, idx, 'state_code');
  const stateTax = cell(row, idx, 'state_tax');
  return {
    formType: 'W-2',
    wagesTipsOtherCents: wages,
    federalIncomeTaxWithheldCents: moneyCell(row, idx, 'fed_tax'),
    socialSecurityWagesCents: moneyCell(row, idx, 'ss_wages', 'wages'),
    socialSecurityTaxWithheldCents: moneyCell(row, idx, 'ss_tax'),
    medicareWagesCents: moneyCell(row, idx, 'medicare_wages', 'wages'),
    medicareTaxWithheldCents: moneyCell(row, idx, 'medicare_tax'),
    socialSecurityTipsCents: 0,
    allocatedTipsCents: 0,
    dependentCareBenefitsCents: 0,
    nonqualifiedPlansCents: 0,
    box12: [],
    statutoryEmployee: false,
    retirementPlan: false,
    thirdPartySickPay: false,
    ...(stateCode.length > 0 ? { stateCode, stateWagesCents: wages } : {}),
    ...(stateTax.length > 0 ? { stateIncomeTaxCents: parseMoneyToCents(stateTax) } : {}),
  };
}

function buildNecPayload(row: readonly string[], idx: ReadonlyMap<string, number>): Form1099NecPayload {
  const stateCode = cell(row, idx, 'state_code');
  const stateTax = cell(row, idx, 'state_tax');
  return {
    formType: '1099-NEC',
    nonemployeeCompCents: moneyCell(row, idx, 'amount'),
    federalTaxWithheldCents: moneyCell(row, idx, 'fed_tax'),
    ...(stateCode.length > 0 ? { stateCode } : {}),
    ...(stateTax.length > 0 ? { stateTaxWithheldCents: parseMoneyToCents(stateTax) } : {}),
  };
}

function importSingleRow(
  store: EformsStore,
  ctx: { payerId: string; taxYear: TaxYear; idx: ReadonlyMap<string, number> },
  row: readonly string[],
): boolean {
  const recipientId = cell(row, ctx.idx, 'recipient_id');
  upsertRecipient(store, {
    id: recipientId,
    legalName: cell(row, ctx.idx, 'legal_name'),
    tin: cell(row, ctx.idx, 'tin'),
    tinType: parseTinType(cell(row, ctx.idx, 'tin_type')),
    address: {
      street: cell(row, ctx.idx, 'street'),
      city: cell(row, ctx.idx, 'city'),
      state: cell(row, ctx.idx, 'state'),
      zip: cell(row, ctx.idx, 'zip'),
    },
    w9Status: parseW9Status(cell(row, ctx.idx, 'w9_status')),
  });
  const formId = cell(row, ctx.idx, 'form_id');
  if (formId.length === 0) return false;
  const formType = (cell(row, ctx.idx, 'form_type') || '1099-NEC').toUpperCase();
  const payload = formType === 'W-2' ? buildW2Payload(row, ctx.idx) : buildNecPayload(row, ctx.idx);
  recordForm(store, { id: formId, taxYear: ctx.taxYear, payerId: ctx.payerId, recipientId, payload });
  return true;
}

/** Import recipients and 1099-NEC/W-2 forms from a QuickBooks/Sage CSV export. */
export function importFormsCsv(
  store: EformsStore,
  payerId: string,
  taxYear: TaxYear,
  csvText: string,
): CsvImportSummary {
  const rows = parseCsv(csvText);
  const header = rows[0];
  if (header === undefined || rows.length < 2) {
    fail('INVALID_INPUT', 'CSV must include a header row and at least one data row');
  }
  const ctx = { payerId, taxYear, idx: buildHeaderIndex(header) };
  let recipientsImported = 0;
  let formsImported = 0;
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    if (row === undefined) continue;
    recipientsImported++;
    if (importSingleRow(store, ctx, row)) formsImported++;
  }
  return { recipientsImported, formsImported };
}
