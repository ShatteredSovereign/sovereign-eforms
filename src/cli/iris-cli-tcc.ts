/**
 * Persist an optional --tcc flag onto the IRIS transmitter payer before export.
 */
import { upsertPayer, type EformsStore, type PayerRecord, type UpsertPayerInput } from '../domain/index.ts';

/** True when a CLI or stored transmitter value is a non-empty string. */
export function presentCliValue(raw: string | undefined): string | undefined {
  if (raw === undefined) return undefined;
  const trimmed = raw.trim();
  return trimmed.length === 0 ? undefined : trimmed;
}

function payerInputWithTcc(payer: PayerRecord, irisTcc: string): UpsertPayerInput {
  return {
    id: payer.id,
    legalName: payer.legalName,
    tin: payer.tin,
    address: payer.address,
    irisTcc,
    cfsfEnabled: payer.cfsfEnabled,
    ...(payer.phone !== undefined ? { phone: payer.phone } : {}),
    ...(payer.dbaName !== undefined ? { dbaName: payer.dbaName } : {}),
    ...(payer.email !== undefined ? { email: payer.email } : {}),
    ...(payer.bsoUserId !== undefined ? { bsoUserId: payer.bsoUserId } : {}),
    ...(payer.stateEmployerId !== undefined ? { stateEmployerId: payer.stateEmployerId } : {}),
    ...(payer.clientId !== undefined ? { clientId: payer.clientId } : {}),
    ...(payer.engagementId !== undefined ? { engagementId: payer.engagementId } : {}),
  };
}

/** Write --tcc onto the first payer when the flag is present. */
export function persistCliTcc(store: EformsStore, flags: ReadonlyMap<string, string>): boolean {
  const tcc = presentCliValue(flags.get('tcc'));
  const payer = store.payers[0];
  if (tcc === undefined || payer === undefined) return false;
  upsertPayer(store, payerInputWithTcc(payer, tcc));
  return true;
}
