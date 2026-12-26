/**
 * Payer and recipient identity checks used by fail-closed preflight.
 */
import { isForeignAddress, postalAddressIssue } from './identity.ts';
import { isIrsTestIssuerTin, requiresBackupWithholding, validateTin } from './tin.ts';
import type { PayerRecord, PreflightIssue, RecipientRecord } from './types.ts';

const IRIS_TCC_PATTERN = /^[A-Z0-9]{5}$/;

function pushAddressIssue(
  address: PayerRecord['address'],
  entityId: string,
  code: string,
  blockers: PreflightIssue[],
): void {
  const issue = postalAddressIssue(address);
  if (issue !== undefined) {
    blockers.push({ severity: 'blocker', code, entityId, message: issue });
  }
  if (isForeignAddress(address)) {
    blockers.push({ severity: 'blocker', code: 'FOREIGN_ADDRESS_UNSUPPORTED', entityId, message: 'IRIS/EFW2 filing currently requires a US mailing address' });
  }
}

function pushIrisPayerChecks(
  payer: PayerRecord,
  channel: 'iris' | 'efw2' | 'all',
  blockers: PreflightIssue[],
  warnings: PreflightIssue[],
): void {
  if (channel === 'efw2') return;
  if (!isIrsTestIssuerTin(payer.tin)) {
    warnings.push({
      severity: 'warning',
      code: 'SMF027_TEST_TIN',
      entityId: payer.id,
      message: 'IRS SMF027: TestCd T transmissions require a 000-prefixed issuer TIN; use TestCd P for production filings',
    });
  }
  const tcc = (payer.irisTcc ?? '').trim().toUpperCase();
  if (!IRIS_TCC_PATTERN.test(tcc)) {
    blockers.push({ severity: 'blocker', code: 'PAYER_TCC_INVALID', entityId: payer.id, message: 'Valid 5-character IRS IRIS TCC is required for 1099/1098 transmission' });
  }
}

/** Validate payer EIN, name, address, TCC, and SMF027 test-TIN guidance. */
export function checkPayer(
  payer: PayerRecord,
  channel: 'iris' | 'efw2' | 'all',
  blockers: PreflightIssue[],
  warnings: PreflightIssue[],
): void {
  const ein = validateTin(payer.tin, 'EIN');
  if (!ein.valid) {
    blockers.push({ severity: 'blocker', code: 'PAYER_EIN_INVALID', entityId: payer.id, message: `Invalid payer EIN: ${ein.reason ?? 'invalid'}` });
  }
  if (payer.legalName.trim().length === 0) {
    blockers.push({ severity: 'blocker', code: 'PAYER_NAME_MISSING', entityId: payer.id, message: 'Payer legal name is required' });
  }
  pushAddressIssue(payer.address, payer.id, 'PAYER_ADDRESS_INVALID', blockers);
  pushIrisPayerChecks(payer, channel, blockers, warnings);
}

/** Validate recipient TIN, name, address, and backup-withholding warning. */
export function checkRecipient(
  rec: RecipientRecord,
  blockers: PreflightIssue[],
  warnings: PreflightIssue[],
): void {
  const tin = validateTin(rec.tin, rec.tinType);
  if (!tin.valid) {
    blockers.push({ severity: 'blocker', code: 'RECIPIENT_TIN_INVALID', entityId: rec.id, message: `Invalid recipient ${rec.tinType} (${tin.masked}): ${tin.reason ?? 'invalid'}` });
  }
  if (rec.legalName.trim().length === 0) {
    blockers.push({ severity: 'blocker', code: 'RECIPIENT_NAME_MISSING', entityId: rec.id, message: 'Recipient legal name is required' });
  }
  pushAddressIssue(rec.address, rec.id, 'RECIPIENT_ADDRESS_INVALID', blockers);
  if (requiresBackupWithholding(rec.w9Status, tin.valid)) {
    warnings.push({
      severity: 'warning',
      code: 'BACKUP_WITHHOLDING_24PCT',
      entityId: rec.id,
      message: `W-9 status is "${rec.w9Status}": 24% IRC §3406 backup withholding applies`,
    });
  }
}
