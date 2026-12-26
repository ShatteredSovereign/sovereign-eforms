/**
 * Formula-injection-safe RFC-4180 CSV parser and encoder (FM-016).
 */
import { stripBidiAndControl } from './validate.ts';

const FORMULA_LEAD_PATTERN = /^\s*[=+\-@\t\r]/;

/** Neutralize leading spreadsheet formula triggers (including after leading whitespace). */
export function neutralizeCsvCell(raw: string): string {
  const clean = stripBidiAndControl(raw);
  if (FORMULA_LEAD_PATTERN.test(clean)) {
    return `'${clean}`;
  }
  return clean;
}

/** Format a single CSV cell per RFC-4180 after formula neutralization. */
export function formatCsvCell(raw: string): string {
  const safe = neutralizeCsvCell(raw);
  if (safe.includes(',') || safe.includes('"') || safe.includes('\n')) {
    return `"${safe.replaceAll('"', '""')}"`;
  }
  return safe;
}

/** Encode rows of strings as formula-safe RFC-4180 CSV with LF line endings. */
export function encodeCsv(rows: readonly (readonly string[])[]): string {
  return rows.map((row) => row.map((cell) => formatCsvCell(cell)).join(',')).join('\n') + '\n';
}

function stripCsvFormulaPrefix(raw: string): string {
  const clean = stripBidiAndControl(raw);
  if (clean.startsWith("'") && FORMULA_LEAD_PATTERN.test(clean.slice(1))) {
    return clean.slice(1);
  }
  return clean;
}

function isEscapedQuote(inQuotes: boolean, ch: string, next: string | undefined): boolean {
  return inQuotes && ch === '"' && next === '"';
}

function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i] ?? '';
    if (isEscapedQuote(inQuotes, ch, line[i + 1])) {
      current += '"';
      i++;
    } else if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      cells.push(stripCsvFormulaPrefix(current));
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(stripCsvFormulaPrefix(current));
  return cells;
}

/** Parse UTF-8 CSV text into a matrix of sanitized cells. */
export function parseCsv(text: string): string[][] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  return lines.map((line) => parseCsvLine(line));
}
