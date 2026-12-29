/**
 * Formula-injection-safe CSV importer for QuickBooks/Sage 1099-NEC & W-2 client exports.
 */
import { fail, parseCsv, parseMoneyToCents, type TaxYear } from '../core/index.ts';
import {
  assertEntityType,
  assertFormType,
  assertPaymentCategory,
  recordForm,
  upsertRecipient,
  type EformsStore,
  type Form1099NecPayload,
  type FormPayload,
  type TinType,
  type W9Status,
} from '../domain/index.ts';
import { buildMiscPayload } from './csv-misc.ts';
import { buildW2Payload, cell, optionalMoney, requireCell, requiredMoney } from './csv-w2.ts';

/** Summary returned after CSV import. */
export interface CsvImportSummary {
  readonly recipientsImported: number;
  readonly formsImported: number;
}

const TIN_TYPES: ReadonlySet<string> = new Set(['EIN', 'SSN', 'ITIN']);
const W9_STATUSES: ReadonlySet<string> = new Set(['verified', 'pending', 'missing', 'tin_mismatch']);

function buildHeaderIndex(header: readonly string[]): ReadonlyMap<string, number> {
  const map = new Map<string, number>();
  for (let i = 0; i < header.length; i++) {
    map.set((header[i] ?? '').trim().toLowerCase(), i);
  }
  return map;
}

function parseTinType(raw: string): TinType {
  const up = raw.toUpperCase();
  if (!TIN_TYPES.has(up)) fail('TIN_INVALID', `Unsupported tin_type: ${raw} (supported: EIN, SSN, ITIN)`);
  return up as TinType;
}

function parseW9Status(raw: string): W9Status {
  const low = raw.toLowerCase();
  if (!W9_STATUSES.has(low)) fail('INVALID_INPUT', `Unsupported w9_status: ${raw}`);
  return low as W9Status;
}

function csvAddress(row: readonly string[], idx: ReadonlyMap<string, number>) {
  const country = cell(row, idx, 'country');
  return {
    street: requireCell(row, idx, 'street'),
    city: requireCell(row, idx, 'city'),
    state: requireCell(row, idx, 'state'),
    zip: requireCell(row, idx, 'zip'),
    ...(country.length > 0 ? { country } : {}),
  };
}

function buildNecPayload(row: readonly string[], idx: ReadonlyMap<string, number>): Form1099NecPayload {
  const stateCode = cell(row, idx, 'state_code');
  const stateTax = cell(row, idx, 'state_tax');
  const paymentCategory = assertPaymentCategory(cell(row, idx, 'payment_category') || undefined);
  return {
    formType: '1099-NEC',
    nonemployeeCompCents: requiredMoney(row, idx, 'amount'),
    federalTaxWithheldCents: optionalMoney(row, idx, 'fed_tax'),
    ...(stateCode.length > 0 ? { stateCode } : {}),
    ...(stateTax.length > 0 ? { stateTaxWithheldCents: parseMoneyToCents(stateTax) } : {}),
    ...(paymentCategory !== undefined ? { paymentCategory } : {}),
  };
}

function payloadFor(formType: FormPayload['formType'], row: readonly string[], idx: ReadonlyMap<string, number>): FormPayload {
  if (formType === 'W-2') return buildW2Payload(row, idx);
  if (formType === '1099-NEC') return buildNecPayload(row, idx);
  if (formType === '1099-MISC') return buildMiscPayload(row, idx);
  fail('UNSUPPORTED_FORM_TYPE', `CSV import supports 1099-NEC, 1099-MISC, and W-2 only, got ${formType}`);
}

function importSingleRow(
  store: EformsStore,
  ctx: { payerId: string; taxYear: TaxYear; idx: ReadonlyMap<string, number>; clientId?: string },
  row: readonly string[],
): boolean {
  const recipientId = requireCell(row, ctx.idx, 'recipient_id');
  const entityType = assertEntityType(cell(row, ctx.idx, 'entity_type') || undefined);
  upsertRecipient(store, {
    id: recipientId,
    legalName: requireCell(row, ctx.idx, 'legal_name'),
    tin: requireCell(row, ctx.idx, 'tin'),
    tinType: parseTinType(requireCell(row, ctx.idx, 'tin_type')),
    address: csvAddress(row, ctx.idx),
    w9Status: parseW9Status(requireCell(row, ctx.idx, 'w9_status')),
    ...(entityType !== undefined ? { entityType } : {}),
    ...(ctx.clientId !== undefined ? { clientId: ctx.clientId } : {}),
  });
  const formId = cell(row, ctx.idx, 'form_id');
  if (formId.length === 0) return false;
  const formType = assertFormType(requireCell(row, ctx.idx, 'form_type'));
  recordForm(store, {
    id: formId,
    taxYear: ctx.taxYear,
    payerId: ctx.payerId,
    recipientId,
    payload: payloadFor(formType, row, ctx.idx),
  });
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
  const clientId = store.payers.find((p) => p.id === payerId)?.clientId;
  const ctx = { payerId, taxYear, idx: buildHeaderIndex(header), ...(clientId !== undefined ? { clientId } : {}) };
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
