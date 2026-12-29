/** User-friendly, all-or-nothing recipient import built on the existing CSV importer. */
import { randomUUID } from 'node:crypto';
import { EformsError, encodeCsv, type TaxYear } from '../core/index.ts';
import { normalizeTinDigits, upsertPayer, type EformsStore, type FilingRecord, type UpsertPayerInput } from '../domain/index.ts';
import { importFormsCsv, type CsvImportSummary } from './csv-import.ts';
import { readRecipientRows, value, type RecipientRow } from './recipient-columns.ts';
import { normalized, problem } from './recipient-normalize.ts';

/** Existing payer or the details of a new payer. */
export type ImportPayer =
  | { readonly existingId: string }
  | { readonly create: UpsertPayerInput };

/** Spreadsheet contents and the payer and tax year chosen for import. */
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

function recipientKey(client: string | undefined, type: string, tin: string): string {
  return JSON.stringify([client ?? '', type, normalizeTinDigits(tin)]);
}

function formKey(f: FilingRecord): string {
  const payload = Object.entries(f.payload).sort(([a], [b]) => a.localeCompare(b));
  return JSON.stringify([f.payerId, f.recipientId, f.taxYear, payload]);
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

function trackForm(ctx: Context, form: FilingRecord | undefined, generated: boolean): void {
  if (form === undefined) return;
  const key = formKey(form);
  if (generated && ctx.existingForms.has(key)) {
    problem('A form for this recipient with the same amounts has already been imported.');
  }
  ctx.existingForms.add(key);
}

function importRow(ctx: Context, source: RecipientRow, index: number): number {
  try {
    const row = normalized(source);
    const generated = !value(row, 'form_id');
    assignIds(ctx, row);
    const keys = [...row.keys()];
    const before = ctx.store.forms.length;
    const summary = importFormsCsv(ctx.store, ctx.payerId, ctx.taxYear, encodeCsv([keys, keys.map((k) => value(row, k))]));
    trackForm(ctx, ctx.store.forms[before], generated);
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
