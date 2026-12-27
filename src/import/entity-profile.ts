/**
 * Import a shared sovereign.entity-profile.v1 file and auto-fill payer/employer metadata
 * used by 1099, W-2, 1096, and W-3 creation. Summaries always mask the EIN.
 */
import { fail } from '../core/index.ts';
import { upsertPayer, type EformsStore, type PayerRecord } from '../domain/index.ts';
import { maskProfileAccount, maskProfileEin, readEntityProfileFile } from './entity-profile-read.ts';
import { validateEntityProfile, type EntityProfile } from './entity-profile-validate.ts';
import { maskProfileValue } from './entity-profile-write.ts';

export {
  ENTITY_PROFILE_MAX_BYTES,
  maskProfileAccount,
  maskProfileEin,
  maskProfileText,
  maskedProfileMessage,
  readEntityProfileFile,
} from './entity-profile-read.ts';
export { ENTITY_PROFILE_SCHEMA, validateEntityProfile, type EntityProfile } from './entity-profile-validate.ts';
export { maskProfileValue, serializeEntityProfile, writeEntityProfileFile } from './entity-profile-write.ts';

/** Masked import summary safe for stdout, UI status, and logs. */
export interface EntityProfileImportSummary {
  readonly ok: true;
  readonly schemaVersion: EntityProfile['schemaVersion'];
  readonly payerId: string;
  readonly legalName: string;
  readonly maskedTin: string;
  readonly dbaName?: string;
  readonly email?: string;
  readonly phone?: string;
  readonly stateRegistrations?: readonly { readonly state: string; readonly accountType: string; readonly accountNumber: string }[];
}

function resolvePayerId(profile: EntityProfile, override: string | undefined): string {
  if (override !== undefined && override.trim().length > 0) return override.trim();
  return profile.payerId ?? 'p1';
}

function requireFilingEin(profile: EntityProfile): string {
  if (profile.ein === undefined) fail('INVALID_INPUT', 'entity-profile ein is required to create a payer');
  return profile.ein;
}

function requireFilingAddress(profile: EntityProfile): NonNullable<EntityProfile['address']> {
  if (profile.address === undefined) fail('ADDRESS_INVALID', 'entity-profile address is required to create a payer');
  return profile.address;
}

/** Apply validated profile metadata onto the store as the filing payer/employer. */
export function applyEntityProfile(
  store: EformsStore,
  profile: EntityProfile,
  payerId?: string,
): PayerRecord {
  return upsertPayer(store, {
    id: resolvePayerId(profile, payerId),
    legalName: profile.legalName,
    tin: requireFilingEin(profile),
    address: requireFilingAddress(profile),
    ...(profile.phone !== undefined ? { phone: profile.phone } : {}),
    ...(profile.dbaName !== undefined ? { dbaName: profile.dbaName } : {}),
    ...(profile.email !== undefined ? { email: profile.email } : {}),
    ...(profile.irisTcc !== undefined ? { irisTcc: profile.irisTcc } : {}),
    ...(profile.clientId !== undefined ? { clientId: profile.clientId } : {}),
  });
}

function maskedRegistrations(profile: EntityProfile): EntityProfileImportSummary['stateRegistrations'] {
  if (profile.stateRegistrations === undefined) return undefined;
  return profile.stateRegistrations.map((row) => ({
    state: row.state,
    accountType: row.accountType,
    accountNumber: maskProfileAccount(row.accountNumber),
  }));
}

/** Build a masked summary for CLI stdout and UI status text. */
export function summarizeEntityProfile(payer: PayerRecord, profile: EntityProfile): EntityProfileImportSummary {
  const registrations = maskedRegistrations(profile);
  return {
    ok: true,
    schemaVersion: profile.schemaVersion,
    payerId: payer.id,
    legalName: payer.legalName,
    maskedTin: maskProfileEin(payer.tin),
    ...(payer.dbaName !== undefined ? { dbaName: payer.dbaName } : {}),
    ...(payer.email !== undefined ? { email: payer.email } : {}),
    ...(payer.phone !== undefined ? { phone: payer.phone } : {}),
    ...(registrations !== undefined ? { stateRegistrations: registrations } : {}),
  };
}

/** Read, validate, and apply an entity-profile.json file to the store. */
export function importEntityProfileFile(
  store: EformsStore,
  filePath: string,
  payerId?: string,
): EntityProfileImportSummary {
  const profile = validateEntityProfile(readEntityProfileFile(filePath));
  const payer = applyEntityProfile(store, profile, payerId);
  return summarizeEntityProfile(payer, profile);
}

/** Parse and apply an already-loaded entity-profile JSON value. */
export function importEntityProfileValue(
  store: EformsStore,
  raw: unknown,
  payerId?: string,
): EntityProfileImportSummary {
  const profile = validateEntityProfile(raw);
  const payer = applyEntityProfile(store, profile, payerId);
  return summarizeEntityProfile(payer, profile);
}

/** Load a profile for CLI auto-fill without mutating the store. */
export function loadEntityProfile(filePath: string): EntityProfile {
  return validateEntityProfile(readEntityProfileFile(filePath));
}

/** Fail closed when a filing command is missing both a payer id and a profile. */
export function requirePayerId(explicit: string | undefined, profile: EntityProfile | undefined): string {
  if (explicit !== undefined && explicit.trim().length > 0) return explicit.trim();
  if (profile?.payerId !== undefined) return profile.payerId;
  if (profile !== undefined) return 'p1';
  fail('INVALID_INPUT', 'Missing required flag: --payer');
}

/** Mask a profile document for CLI, UI, API, log, and archive display. */
export function maskedEntityProfileView(raw: unknown): unknown {
  return maskProfileValue(raw);
}
