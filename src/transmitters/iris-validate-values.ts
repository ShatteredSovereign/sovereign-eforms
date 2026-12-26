/**
 * TIN digit and IRS decimal-amount checks for IRIS XML.
 * Diagnostic messages mask TINs to last-4.
 */
import { maskTin } from '../domain/index.ts';
import { textValues, type XmlScanResult } from './iris-scan.ts';
import { IRS_AMOUNT_PATTERN, TIN_DIGITS_PATTERN } from './iris-schema.ts';
import type { IrisDiagnostic } from './iris-validate-rules.ts';

function diag(code: string, path: string, message: string): IrisDiagnostic {
  return { code, path, message };
}

function maskDigits(raw: string): string {
  if (raw.length < 4) return '****';
  return maskTin(raw, raw.startsWith('9') ? 'EIN' : 'SSN');
}

function checkTins(scan: XmlScanResult): IrisDiagnostic[] {
  const out: IrisDiagnostic[] = [];
  for (const tin of textValues(scan.textNodes, 'TIN')) {
    if (!TIN_DIGITS_PATTERN.test(tin)) {
      out.push(diag('IRIS_TIN_INVALID', 'TIN', `TIN must be 9 digits (masked ${maskDigits(tin)})`));
    }
  }
  return out;
}

function checkAmounts(scan: XmlScanResult): IrisDiagnostic[] {
  const out: IrisDiagnostic[] = [];
  for (const node of scan.textNodes) {
    if (node.name.endsWith('Amt') && !IRS_AMOUNT_PATTERN.test(node.value)) {
      out.push(diag('IRIS_AMOUNT_INVALID', node.name, `${node.name} must be an IRS decimal with two fractional digits`));
    }
  }
  return out;
}

/** Check TIN digits and IRS decimal amounts. */
export function checkTinsAndAmounts(scan: XmlScanResult): IrisDiagnostic[] {
  return [...checkTins(scan), ...checkAmounts(scan)];
}
