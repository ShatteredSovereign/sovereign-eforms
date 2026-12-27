/**
 * CLI handlers for sef profile import and --entity-profile auto-fill.
 * Stdout summaries always carry a masked EIN.
 */
import {
  applyEntityProfile,
  importEntityProfileFile,
  loadEntityProfile,
  requirePayerId,
  type EntityProfile,
} from '../import/index.ts';
import { loadStore, saveStore, upsertPayer, type EformsStore } from '../domain/index.ts';
import { resolveModuleDataDir } from '../module-contract/index.ts';
import { requireFlag } from './args.ts';

function resolveDataDir(flags: ReadonlyMap<string, string>): string {
  const base = flags.get('data-dir') ?? '.sovereign-eforms';
  return resolveModuleDataDir(base);
}

/** Load --entity-profile when present; otherwise return undefined. */
export function optionalEntityProfile(flags: ReadonlyMap<string, string>): EntityProfile | undefined {
  const path = flags.get('entity-profile');
  return path === undefined ? undefined : loadEntityProfile(path);
}

/** Apply --entity-profile onto the store, returning the loaded profile when used. */
export function applyEntityProfileFlag(
  store: EformsStore,
  flags: ReadonlyMap<string, string>,
): EntityProfile | undefined {
  const path = flags.get('entity-profile');
  if (path === undefined) return undefined;
  const profile = loadEntityProfile(path);
  applyEntityProfile(store, profile, flags.get('id') ?? flags.get('payer'));
  return profile;
}

function flagOrProfile(flags: ReadonlyMap<string, string>, flag: string, fallback: string | undefined): string {
  const value = flags.get(flag);
  if (value !== undefined && value.trim().length > 0) return value.trim();
  if (fallback !== undefined && fallback.length > 0) return fallback;
  return requireFlag(flags, flag);
}

function profilePayerId(profile: EntityProfile | undefined): string | undefined {
  if (profile === undefined) return undefined;
  return profile.payerId ?? 'p1';
}

function optionalAssign<T extends string>(key: T, value: string | undefined): Partial<Record<T, string>> {
  return value === undefined ? {} : { [key]: value } as Partial<Record<T, string>>;
}

function payerAddressFrom(
  flags: ReadonlyMap<string, string>,
  profile: EntityProfile | undefined,
): Parameters<typeof upsertPayer>[1]['address'] {
  const address = profile?.address;
  return {
    street: flagOrProfile(flags, 'street', address?.street),
    city: flagOrProfile(flags, 'city', address?.city),
    state: flagOrProfile(flags, 'state', address?.state),
    zip: flagOrProfile(flags, 'zip', address?.zip),
    ...(flags.has('country') ? { country: requireFlag(flags, 'country') } : {}),
  };
}

function profileField(profile: EntityProfile | undefined, key: 'legalName' | 'ein' | 'phone' | 'irisTcc' | 'dbaName' | 'email'): string | undefined {
  return profile === undefined ? undefined : profile[key];
}

/** Resolve payer upsert fields from CLI flags, filling gaps from --entity-profile. */
export function payerInputFromFlags(
  flags: ReadonlyMap<string, string>,
  profile: EntityProfile | undefined,
): Parameters<typeof upsertPayer>[1] {
  return {
    id: flagOrProfile(flags, 'id', profilePayerId(profile)),
    legalName: flagOrProfile(flags, 'name', profileField(profile, 'legalName')),
    tin: flagOrProfile(flags, 'ein', profileField(profile, 'ein')),
    address: payerAddressFrom(flags, profile),
    ...optionalAssign('phone', flags.get('phone') ?? profileField(profile, 'phone')),
    ...optionalAssign('irisTcc', flags.get('tcc') ?? profileField(profile, 'irisTcc')),
    ...optionalAssign('dbaName', profileField(profile, 'dbaName')),
    ...optionalAssign('email', profileField(profile, 'email')),
  };
}

/** Import entity-profile.json into the local store. */
export function cmdProfileImport(flags: ReadonlyMap<string, string>): unknown {
  const dir = resolveDataDir(flags);
  const store = loadStore(dir);
  const summary = importEntityProfileFile(store, requireFlag(flags, 'file'), flags.get('id'));
  saveStore(dir, store);
  return summary;
}

/** Resolve the payer id for filing commands, honoring --entity-profile. */
export function filingPayerId(flags: ReadonlyMap<string, string>, profile: EntityProfile | undefined): string {
  return requirePayerId(flags.get('payer') ?? flags.get('id'), profile);
}
