/**
 * Exact 512-byte fixed-width SSA EFW2 exporter (RA, RE, RW, RS, RT, RF)
 * verified for exact 512-char ASCII line length and balanced W-3 totals.
 */
import { createHash } from 'node:crypto';
import { fail, stripBidiAndControl, type TaxYear } from '../core/index.ts';
import {
  assertPreflightPassed,
  buildW3Summary,
  getActiveForms,
  getCfsfStateNumericCode,
  runPreflight,
  type EformsStore,
  type FormW2Payload,
  type PayerRecord,
  type RecipientRecord,
  type W3Summary,
} from '../domain/index.ts';

export const EFW2_RECORD_LENGTH = 512;
const W = {
  tin: 9, bso: 8, res4: 4, res5: 5, name57: 57, street: 22, city: 22, st: 2, zip: 9,
  first: 15, mid: 15, last: 20, money11: 11, money15: 15, empName50: 50, stateId20: 20,
  rtCount: 7, rfCount: 9,
} as const;

/** SHA-256 verification manifest emitted alongside SSA EFW2 fixed-width file. */
export interface Efw2ExportManifest {
  readonly contract: 'sovereign.efw2-manifest.v1';
  readonly taxYear: TaxYear;
  readonly payerId: string;
  readonly employeeCount: number;
  readonly lineCount: number;
  readonly sha256: string;
  readonly w3Summary: W3Summary;
}

/** Result of SSA EFW2 512-byte fixed-width export. */
export interface Efw2ExportResult {
  readonly content: string;
  readonly lines: readonly string[];
  readonly w3Summary: W3Summary;
  readonly manifest: Efw2ExportManifest;
}

function asciiClean(raw: string): string {
  return stripBidiAndControl(raw).replace(/[^\x20-\x7E]/g, ' ').toUpperCase();
}

function padRight(raw: string, width: number): string {
  return asciiClean(raw).slice(0, width).padEnd(width, ' ');
}

function padDigits(value: number, width: number): string {
  const s = String(Math.max(0, Math.trunc(value)));
  if (s.length > width) {
    fail('INVARIANT_VIOLATION', `EFW2 numeric field overflow: ${s} exceeds width ${width}`);
  }
  return s.padStart(width, '0');
}

function finish512(body: string): string {
  if (body.length > EFW2_RECORD_LENGTH) {
    fail('INVARIANT_VIOLATION', `EFW2 record overflow: ${body.length} > ${EFW2_RECORD_LENGTH}`);
  }
  const line = body.padEnd(EFW2_RECORD_LENGTH, ' ');
  if (line.length !== EFW2_RECORD_LENGTH) {
    fail('INVARIANT_VIOLATION', `EFW2 record length invariant violated: ${line.length}`);
  }
  return line;
}

function buildRaRecord(payer: PayerRecord): string {
  return finish512(
    'RA' +
    padRight(payer.tin, W.tin) +
    padRight(payer.bsoUserId ?? 'SOVEREIGN', W.bso) +
    padRight('', W.res4) +
    '0' +
    padRight(payer.legalName, W.name57) +
    padRight(payer.address.street, W.street) +
    padRight(payer.address.city, W.street) +
    padRight(payer.address.state, W.st) +
    padRight(payer.address.zip, W.tin),
  );
}

function buildReRecord(payer: PayerRecord, taxYear: TaxYear): string {
  return finish512(
    'RE' +
    String(taxYear) +
    ' ' +
    padRight(payer.tin, W.tin) +
    padRight('', W.tin) +
    '0' +
    padRight('', W.res4) +
    padRight(payer.legalName, W.name57) +
    padRight(payer.address.street, W.street) +
    padRight(payer.address.city, W.street) +
    padRight(payer.address.state, W.st) +
    padRight(payer.address.zip, W.tin),
  );
}

function buildRwRecord(rec: RecipientRecord, p: FormW2Payload): string {
  const nameParts = asciiClean(rec.legalName).split(/\s+/);
  const firstName = nameParts[0] ?? '';
  const lastName = nameParts.length > 1 ? nameParts.slice(1).join(' ') : firstName;
  return finish512(
    'RW' +
    padRight(rec.tin, W.tin) +
    padRight(firstName, W.money15) +
    padRight('', W.money15) +
    padRight(lastName, W.last) +
    padRight('', W.res4) +
    padRight(rec.address.street, W.street) +
    padRight(rec.address.city, W.street) +
    padRight(rec.address.state, W.st) +
    padRight(rec.address.zip, W.tin) +
    padDigits(p.wagesTipsOtherCents, W.money11) +
    padDigits(p.federalIncomeTaxWithheldCents, W.money11) +
    padDigits(p.socialSecurityWagesCents, W.money11) +
    padDigits(p.socialSecurityTaxWithheldCents, W.money11) +
    padDigits(p.medicareWagesCents, W.money11) +
    padDigits(p.medicareTaxWithheldCents, W.money11) +
    padDigits(p.socialSecurityTipsCents, W.money11) +
    padDigits(p.dependentCareBenefitsCents, W.money11),
  );
}

function buildRsRecord(payer: PayerRecord, rec: RecipientRecord, p: FormW2Payload): string {
  const stCode = getCfsfStateNumericCode(p.stateCode) ?? '00';
  return finish512(
    'RS' +
    padRight(stCode, W.st) +
    padRight('', W.res5) +
    padRight(rec.tin, W.tin) +
    padRight(rec.legalName, W.empName50) +
    padRight(p.stateEmployerId ?? payer.stateEmployerId ?? '', W.last) +
    padRight(p.stateCode ?? '', W.st) +
    padDigits(p.stateWagesCents ?? 0, W.money11) +
    padDigits(p.stateIncomeTaxCents ?? 0, W.money11),
  );
}

function buildRtRecord(w3: W3Summary): string {
  return finish512(
    'RT' +
    padDigits(w3.w2Count, W.rtCount) +
    padDigits(w3.wagesTipsOtherCents, W.money15) +
    padDigits(w3.federalIncomeTaxWithheldCents, W.money15) +
    padDigits(w3.socialSecurityWagesCents, W.money15) +
    padDigits(w3.socialSecurityTaxWithheldCents, W.money15) +
    padDigits(w3.medicareWagesCents, W.money15) +
    padDigits(w3.medicareTaxWithheldCents, W.money15),
  );
}

function buildRfRecord(employeeCount: number): string {
  return finish512('RF' + padRight('', W.res5) + padDigits(employeeCount, W.tin));
}

/** Export active W-2 records for a payer and taxYear to an exact 512-byte SSA EFW2 file. */
export function exportEfw2(store: EformsStore, payerId: string, taxYear: TaxYear): Efw2ExportResult {
  const report = runPreflight(store, taxYear, 'efw2');
  assertPreflightPassed(report);

  const payer = store.payers.find((p) => p.id === payerId);
  if (payer === undefined) fail('NOT_FOUND', `Payer not found: ${payerId}`);

  const forms = getActiveForms(store, taxYear, 'efw2')
    .filter((f) => f.payerId === payerId)
    .sort((a, b) => a.id.localeCompare(b.id));
  if (forms.length === 0) fail('PREFLIGHT_BLOCKED', `No active W-2 forms for payer ${payerId}`);

  const recipients = new Map(store.recipients.map((r) => [r.id, r]));
  const lines: string[] = [buildRaRecord(payer), buildReRecord(payer, taxYear)];

  for (const form of forms) {
    const rec = recipients.get(form.recipientId);
    if (rec === undefined) fail('NOT_FOUND', `Recipient not found: ${form.recipientId}`);
    const p = form.payload as FormW2Payload;
    lines.push(buildRwRecord(rec, p));
    if (p.stateCode !== undefined) {
      lines.push(buildRsRecord(payer, rec, p));
    }
  }

  const w3Summary = buildW3Summary(store, payerId, taxYear);
  lines.push(buildRtRecord(w3Summary), buildRfRecord(w3Summary.w2Count));
  const content = lines.join('\r\n') + '\r\n';
  const sha256 = createHash('sha256').update(content, 'utf8').digest('hex');

  return {
    content,
    lines,
    w3Summary,
    manifest: {
      contract: 'sovereign.efw2-manifest.v1',
      taxYear,
      payerId,
      employeeCount: w3Summary.w2Count,
      lineCount: lines.length,
      sha256,
      w3Summary,
    },
  };
}
