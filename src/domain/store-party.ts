/**
 * Build sanitized payer and recipient records, preserving optional client-file links.
 */
import { assertNonEmptyText, assertSafeId } from '../core/index.ts';
import { optionalSafeId } from './client-link.ts';
import { assertEntityType, assertPartyTin, assertTinMatchesEntity, sanitizePostalAddress } from './identity.ts';
import type { PayeeEntityType } from './reportability.ts';
import { requiresBackupWithholding, validateTin } from './tin.ts';
import type { PayerRecord, PostalAddress, RecipientRecord, TinType, W9Status } from './types.ts';

const MAX_NAME_LEN = 120;
const MAX_PHONE_LEN = 20;
const MAX_EMAIL_LEN = 120;
const MAX_TCC_LEN = 10;
const MAX_BSO_LEN = 20;
const MAX_STATE_ID_LEN = 30;
const MAX_ACCOUNT_LEN = 30;

/** Input to create or update a payer. */
export interface UpsertPayerInput {
  readonly id: string;
  readonly legalName: string;
  readonly tin: string;
  readonly address: PostalAddress;
  readonly phone?: string;
  readonly dbaName?: string;
  readonly email?: string;
  readonly irisTcc?: string;
  readonly bsoUserId?: string;
  readonly stateEmployerId?: string;
  readonly cfsfEnabled?: boolean;
  readonly clientId?: string;
  readonly engagementId?: string;
}

/** Input to create or update a recipient / payee / employee. */
export interface UpsertRecipientInput {
  readonly id: string;
  readonly legalName: string;
  readonly tin: string;
  readonly tinType: TinType;
  readonly address: PostalAddress;
  readonly w9Status: W9Status;
  readonly accountNumber?: string;
  readonly entityType?: PayeeEntityType;
  readonly clientId?: string;
}

function preservedId(explicit: string | undefined, previous: string | undefined, label: string): string | undefined {
  return optionalSafeId(explicit, label) ?? optionalSafeId(previous, label);
}

function optionalText(raw: string | undefined, label: string, maxLen: number): string | undefined {
  return raw !== undefined ? assertNonEmptyText(raw, label, maxLen) : undefined;
}

function payerOptionalFields(
  input: UpsertPayerInput,
): Pick<PayerRecord, 'phone' | 'dbaName' | 'email' | 'irisTcc' | 'bsoUserId' | 'stateEmployerId'> {
  const phone = optionalText(input.phone, 'phone', MAX_PHONE_LEN);
  const dbaName = optionalText(input.dbaName, 'dbaName', MAX_NAME_LEN);
  const email = optionalText(input.email, 'email', MAX_EMAIL_LEN);
  const irisTcc = optionalText(input.irisTcc, 'irisTcc', MAX_TCC_LEN);
  const bsoUserId = optionalText(input.bsoUserId, 'bsoUserId', MAX_BSO_LEN);
  const stateEmployerId = optionalText(input.stateEmployerId, 'stateEmployerId', MAX_STATE_ID_LEN);
  return {
    ...(phone !== undefined ? { phone } : {}),
    ...(dbaName !== undefined ? { dbaName } : {}),
    ...(email !== undefined ? { email } : {}),
    ...(irisTcc !== undefined ? { irisTcc: irisTcc.toUpperCase() } : {}),
    ...(bsoUserId !== undefined ? { bsoUserId } : {}),
    ...(stateEmployerId !== undefined ? { stateEmployerId } : {}),
  };
}

function clientLinkFields(
  clientId: string | undefined,
  engagementId: string | undefined,
): Pick<PayerRecord, 'clientId' | 'engagementId'> {
  return {
    ...(clientId !== undefined ? { clientId } : {}),
    ...(engagementId !== undefined ? { engagementId } : {}),
  };
}

/** Sanitize a payer upsert, keeping prior client/engagement links when omitted. */
export function buildPayerRecord(input: UpsertPayerInput, previous: PayerRecord | undefined): PayerRecord {
  const clientId = preservedId(input.clientId, previous?.clientId, 'payer.clientId');
  const engagementId = preservedId(input.engagementId, previous?.engagementId, 'payer.engagementId');
  return {
    id: assertSafeId(input.id, 'payer.id'),
    legalName: assertNonEmptyText(input.legalName, 'payer.legalName', MAX_NAME_LEN),
    tin: assertPartyTin(input.tin, 'EIN'),
    tinType: 'EIN',
    address: sanitizePostalAddress(input.address),
    ...payerOptionalFields(input),
    cfsfEnabled: input.cfsfEnabled ?? true,
    ...clientLinkFields(clientId, engagementId),
  };
}

/** Sanitize a recipient upsert, keeping a prior client link when omitted. */
export function buildRecipientRecord(
  input: UpsertRecipientInput,
  previous: RecipientRecord | undefined,
): RecipientRecord {
  const tinDigits = assertPartyTin(input.tin, input.tinType);
  const entityType = assertEntityType(input.entityType) ?? previous?.entityType;
  assertTinMatchesEntity(input.tinType, entityType);
  const check = validateTin(tinDigits, input.tinType);
  const clientId = preservedId(input.clientId, previous?.clientId, 'recipient.clientId');
  return {
    id: assertSafeId(input.id, 'recipient.id'),
    legalName: assertNonEmptyText(input.legalName, 'recipient.legalName', MAX_NAME_LEN),
    tin: tinDigits,
    tinType: input.tinType,
    address: sanitizePostalAddress(input.address),
    w9Status: input.w9Status,
    backupWithholdingRequired: requiresBackupWithholding(input.w9Status, check.valid),
    ...(input.accountNumber !== undefined ? { accountNumber: assertNonEmptyText(input.accountNumber, 'accountNumber', MAX_ACCOUNT_LEN) } : {}),
    ...(entityType !== undefined ? { entityType } : {}),
    ...(clientId !== undefined ? { clientId } : {}),
  };
}
