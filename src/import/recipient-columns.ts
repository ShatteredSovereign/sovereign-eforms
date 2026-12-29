/** Plain column names accepted by the recipient import screen. */
import { EformsError, parseCsv } from '../core/index.ts';

export const RECIPIENT_COLUMNS: ReadonlyMap<string, string> = new Map([
  ['legal_name', 'Legal name'], ['tin', 'Tax ID'], ['tin_type', 'Tax ID type'],
  ['street', 'Street'], ['city', 'City'], ['state', 'State'], ['zip', 'ZIP'],
  ['w9_status', 'W-9 status'], ['form_type', 'Form type'], ['amount', 'Contractor payment'],
  ['wages', 'Wages'], ['fed_tax', 'Federal tax withheld'],
  ['ss_wages', 'Social Security wages'], ['ss_tax', 'Social Security tax'],
  ['medicare_wages', 'Medicare wages'], ['medicare_tax', 'Medicare tax'],
  ['state_code', 'Withholding state'], ['state_tax', 'State tax withheld'],
  ['country', 'Country'], ['entity_type', 'Recipient type'], ['payment_category', 'Payment category'],
  ['recipient_id', 'Recipient reference'], ['form_id', 'Form reference'],
]);

const REQUIRED = ['legal_name', 'tin', 'street', 'city', 'state', 'zip'] as const;
const MAX_ROWS = 5000;
const keyOf = (s: string): string => s.trim().replace(/^\uFEFF/, '').toLowerCase().replace(/[\s_-]+/g, '');

const ALIASES: ReadonlyMap<string, string> = (() => {
  const map = new Map<string, string>();
  for (const [key, label] of RECIPIENT_COLUMNS) {
    map.set(keyOf(key), key);
    map.set(keyOf(label), key);
  }
  const extra: readonly (readonly [string, string])[] = [
    ['name', 'legal_name'], ['recipient name', 'legal_name'], ['ssn', 'tin'],
    ['ein', 'tin'], ['amount', 'amount'], ['street address', 'street'], ['address', 'street'],
    ['zip code', 'zip'], ['postal code', 'zip'],
  ];
  for (const [alias, key] of extra) map.set(keyOf(alias), key);
  return map;
})();

export type RecipientRow = Map<string, string>;

function headers(row: readonly string[]): string[] {
  const seen = new Set<string>();
  const result = row.map((raw, i) => {
    const key = ALIASES.get(keyOf(raw));
    if (key === undefined) throw new EformsError('INVALID_INPUT', 'Column ' + String(i + 1) + ' is not recognized. Use the column names in the downloadable template.');
    if (seen.has(key)) throw new EformsError('INVALID_INPUT', 'The column ' + (RECIPIENT_COLUMNS.get(key) ?? '') + ' appears more than once. Keep only one.');
    seen.add(key);
    return key;
  });
  const missing = REQUIRED.filter((k) => !seen.has(k)).map((k) => RECIPIENT_COLUMNS.get(k));
  if (missing.length > 0) throw new EformsError('INVALID_INPUT', 'The spreadsheet is missing these columns: ' + missing.join(', ') + '.');
  return result;
}

function validateLines(text: string): void {
  for (const [i, line] of text.split(/\r?\n/).filter((l) => l.trim().length > 0).entries()) {
    const quotes = line.split('"').length - 1;
    if (quotes % 2 !== 0) throw new EformsError('INVALID_INPUT', 'Spreadsheet row ' + String(i + 1) + ' has an unmatched quotation mark. Keep each recipient on one row and try again.');
  }
}

/** Read a CSV spreadsheet and normalize its column headings. */
export function readRecipientRows(text: string): RecipientRow[] {
  if (text.includes('\u0000')) throw new EformsError('INVALID_INPUT', 'This file could not be read as a CSV spreadsheet. Save it as a CSV file and try again.');
  validateLines(text);
  const rows = parseCsv(text);
  const first = rows[0];
  if (first === undefined || rows.length < 2) throw new EformsError('INVALID_INPUT', 'The spreadsheet needs a row of column names and at least one recipient.');
  if (rows.length - 1 > MAX_ROWS) throw new EformsError('INVALID_INPUT', 'Import up to 5000 recipients at a time. Split this spreadsheet into smaller files.');
  const keys = headers(first);
  return rows.slice(1).map((row, i) => {
    if (row.length > keys.length) throw new EformsError('INVALID_INPUT', 'Spreadsheet row ' + String(i + 2) + ' has more values than there are columns.');
    return new Map(keys.map((key, j) => [key, (row[j] ?? '').trim()]));
  });
}

/** Read a spreadsheet column, returning an empty string when absent. */
export function value(row: ReadonlyMap<string, string>, key: string): string {
  return row.get(key) ?? '';
}
