/** User-friendly, all-or-nothing recipient import built on the existing CSV importer. */
import { randomUUID } from 'node:crypto';
import { EformsError, encodeCsv, parseMoneyToCents, type TaxYear } from '../core/index.ts';
import { normalizeTinDigits, upsertPayer, type EformsStore, type FilingRecord, type UpsertPayerInput } from '../domain/index.ts';
import { importFormsCsv, type CsvImportSummary } from './csv-import.ts';
import { readRecipientRows, value, RECIPIENT_COLUMNS, type RecipientRow } from './recipient-columns.ts';

export type ImportPayer =
  | { readonly existingId: string }
  | { readonly create: UpsertPayerInput };

export interface RecipientImportInput {
  readonly csv: string;
  readonly payer: ImportPayer;
  readonly taxYear: TaxYear;
}

interface Context {
  readonly store: EformsStore;
  readonly payerId: string;
  readonly clientId: string | undefined;
  readonly taxYear: TaxYear;
  readonly recipients: Map<string, string>;
  readonly existingForms: Set<string>;
}

const W9: ReadonlyMap<string, string> = new Map([
  ['', 'pending'], ['pending', 'pending'], ['verified', 'verified'], ['received', 'verified'],
  ['missing', 'missing'], ['mismatch', 'tin_mismatch'], ['tin_mismatch', 'tin_mismatch'],
]);

function problem(message: string): never {
  throw new EformsError('INVALID_INPUT', message);
}

function tinType(row: RecipientRow): string {
  const explicit = value(row, 'tin_type').toUpperCase();
  if (explicit) return explicit;
  const tin = value(row, 'tin');
  if (/^\d{2}-\d{7}$/.test(tin)) return 'EIN';
  if (/^\d{3}-\d{2}-\d{4}$/.test(tin)) return tin.startsWith('9') ? 'ITIN' : 'SSN';
  return problem('Enter SSN, EIN, or ITIN in the Tax ID type column.');
}

function inferredForm(row: RecipientRow): string {
  const amount = value(row, 'amount');
  const wages = value(row, 'wages');
  if (amount && wages) problem('Fill in either Contractor payment or Wages, or specify the Form type.');
  if (amount) return '1099-NEC';
  return wages ? 'W-2' : '';
}

function recipientKey(client: string | undefined, type: string, tin: string): string {
  return JSON.stringify([client ?? '', type, normalizeTinDigits(tin)]);
}

function formKey(f: FilingRecord): string {
  const payload = Object.entries(f.payload).sort(([a], [b]) => a.localeCompare(b));
  return JSON.stringify([f.payerId, f.recipientId, f.taxYear, payload]);
}

function formType(row: RecipientRow): string {
  const raw = value(row, 'form_type').toUpperCase() || inferredForm(row);
  const form = raw === 'W2' ? 'W-2' : raw;
  if (form && !['1099-NEC', 'W-2'].includes(form)) problem('Form type must be 1099-NEC or W-2.');
  if (!form && value(row, 'form_id')) problem('A form reference needs a matching form type.');
  return form;
}

function normalized(row: RecipientRow): RecipientRow {
  for (const key of ['legal_name', 'tin', 'street', 'city', 'state', 'zip']) {
    if (!value(row, key)) problem('Fill in ' + (RECIPIENT_COLUMNS.get(key) ?? '') + '.');
  }
  const out = new Map(row);
  out.set('tin_type', tinType(row));
  out.set('state', value(row, 'state').toUpperCase());
  const w9 = W9.get(value(row, 'w9_status').toLowerCase());
  if (w9 === undefined) return problem('Enter Verified, Pending, Missing, or Mismatch in the W-9 status column.');
  out.set('w9_status', w9);
  out.set('form_type', formType(row));
  for (const key of ['amount', 'wages', 'fed_tax']) {
    if (value(row, key)) parseMoneyToCents(value(row, key));
  }
  return out;
}

function assignIds(ctx: Context, row: RecipientRow): void {
  const key = recipientKey(ctx.clientId, value(row, 'tin_type'), value(row, 'tin'));
  if (!value(row, 'recipient_id')) row.set('recipient_id', ctx.recipients.get(key) ?? 'recipient-' + randomUUID());
  ctx.recipients.set(key, value(row, 'recipient_id'));
  if (value(row, 'form_type') && !value(row, 'form_id')) row.set('form_id', 'form-' + randomUUID());
}

const ERRORS: readonly (readonly [RegExp, string])[] = [
  [/duplicate form/i, 'A form in this spreadsheet has already been imported.'],
  [/TIN|tin|SSN|EIN|ITIN/, 'Check the recipient tax ID and its type.'],
  [/address|zip|USPS|state/i, 'Check the street address, city, two-letter state, and ZIP code.'],
  [/currency|cents|negative|amount/i, 'Check the payment, wages, and withholding amounts. Use zero or positive dollar amounts.'],
  [/belongs to client/i, 'This recipient belongs to a different client. Add the recipient separately for this client.'],
  [/entityType|entity type/i, 'Check the recipient type.'],
  [/paymentCategory/i, 'Enter General or Attorneys fees in the Payment category column.'],
];

function friendlyError(err: unknown, row: number): EformsError {
  if (!(err instanceof EformsError)) throw err;
  const own = err.code === 'INVALID_INPUT' && /^(Fill in |Enter |Form type |A form )/.test(err.message);
  const message = own ? err.message : ERRORS.find(([pattern]) => pattern.test(err.message))?.[1] ?? 'Check the information in this row.';
  return new EformsError(err.code, 'Spreadsheet row ' + String(row) + ': ' + message + ' Nothing was imported.');
}

function importRow(ctx: Context, source: RecipientRow, index: number): number {
  try {
    const row = normalized(source);
    const generated = !value(row, 'form_id');
    assignIds(ctx, row);
    const keys = [...row.keys()];
    const before = ctx.store.forms.length;
    const summary = importFormsCsv(ctx.store, ctx.payerId, ctx.taxYear, encodeCsv([keys, keys.map((k) => value(row, k))]));
    const form = ctx.store.forms[before];
    if (generated && form !== undefined && ctx.existingForms.has(formKey(form))) {
      problem('A form for this recipient with the same amounts has already been imported.');
    }
    if (form !== undefined) ctx.existingForms.add(formKey(form));
    return summary.formsImported;
  } catch (err) {
    throw friendlyError(err, index + 2);
  }
}

function selectPayer(store: EformsStore, payer: ImportPayer): string {
  if ('create' in payer) {
    try {
      return upsertPayer(store, payer.create).id;
    } catch (err) {
      if (!(err instanceof EformsError)) throw err;
      return problem('Check the payer details, including the employer identification number and address. Nothing was imported.');
    }
  }
  if (!store.payers.some((p) => p.id === payer.existingId)) problem('Choose an existing payer or add a new one.');
  return payer.existingId;
}

/** Prepare an atomic import in memory. The caller saves only after every row succeeds. */
export function importRecipientsFromScreen(store: EformsStore, input: RecipientImportInput): CsvImportSummary {
  const rows = readRecipientRows(input.csv);
  const payerId = selectPayer(store, input.payer);
  const clientId = store.payers.find((p) => p.id === payerId)?.clientId;
  const recipients = new Map(store.recipients.map((r) => [recipientKey(r.clientId, r.tinType, r.tin), r.id]));
  const existingForms = new Set(store.forms.filter((f) => f.status !== 'void').map(formKey));
  const ctx: Context = { store, payerId, clientId, taxYear: input.taxYear, recipients, existingForms };
  const formsImported = rows.reduce((sum, row, i) => sum + importRow(ctx, row, i), 0);
  return { recipientsImported: rows.length, formsImported };
}
