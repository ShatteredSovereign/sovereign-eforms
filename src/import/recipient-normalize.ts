/** Normalize and validate recipient spreadsheet rows before importing them. */
import { EformsError, parseMoneyToCents } from '../core/index.ts';
import { value, RECIPIENT_COLUMNS, type RecipientRow } from './recipient-columns.ts';

const W9: ReadonlyMap<string, string> = new Map([
  ['', 'pending'], ['pending', 'pending'], ['verified', 'verified'], ['received', 'verified'],
  ['missing', 'missing'], ['mismatch', 'tin_mismatch'], ['tin_mismatch', 'tin_mismatch'],
]);

/** Stop the import with a message for the user. */
export function problem(message: string): never {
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

function formType(row: RecipientRow): string {
  const raw = value(row, 'form_type').toUpperCase() || inferredForm(row);
  const form = raw === 'W2' ? 'W-2' : raw;
  if (form && !['1099-NEC', 'W-2'].includes(form)) problem('Form type must be 1099-NEC or W-2.');
  if (!form && value(row, 'form_id')) problem('A form reference needs a matching form type.');
  return form;
}

/** Validate one spreadsheet row and return normalized values. */
export function normalized(row: RecipientRow): RecipientRow {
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
