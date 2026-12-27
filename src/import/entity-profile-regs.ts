/**
 * State registration parsers for sovereign.entity-profile.v1.
 */
import { fail } from '../core/index.ts';
import { asProfileObject, optionalProfileString } from './entity-profile-shape.ts';

const MAX_REGS = 64;
const US_STATE_DC: ReadonlySet<string> = new Set(
  'AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' '),
);

/** One state tax or payroll registration row. */
export interface EntityProfileStateRegistration {
  readonly state: string;
  readonly accountType: string;
  readonly accountNumber: string;
  readonly effectiveDate?: string;
}

function requireState(raw: string, label: string): string {
  const code = raw.trim().toUpperCase();
  if (!US_STATE_DC.has(code)) fail('INVALID_INPUT', `${label} must be a 2-letter US state or DC code`);
  return code;
}

function readRegRow(value: unknown, index: number): EntityProfileStateRegistration {
  const rec = asProfileObject(value, `stateRegistrations[${index}]`);
  const state = optionalProfileString(rec, 'state');
  if (state === undefined) fail('INVALID_INPUT', `stateRegistrations[${index}].state is required`);
  const accountType = optionalProfileString(rec, 'accountType') ?? 'state';
  const accountNumber = optionalProfileString(rec, 'accountNumber') ?? optionalProfileString(rec, 'registrationId');
  if (accountNumber === undefined) {
    fail('INVALID_INPUT', `stateRegistrations[${index}].accountNumber is required`);
  }
  const effectiveDate = optionalProfileString(rec, 'effectiveDate');
  return {
    state: requireState(state, `stateRegistrations[${index}].state`),
    accountType,
    accountNumber,
    ...(effectiveDate !== undefined ? { effectiveDate } : {}),
  };
}

function readRegArray(value: unknown): EntityProfileStateRegistration[] {
  if (!Array.isArray(value)) fail('INVALID_INPUT', 'stateRegistrations must be an array');
  if (value.length > MAX_REGS) fail('INVALID_INPUT', `stateRegistrations exceeds ${MAX_REGS} entries`);
  return value.map((item, i) => readRegRow(item, i));
}

function mapToRegs(value: unknown, accountType: string, label: string): EntityProfileStateRegistration[] {
  const rec = asProfileObject(value, label);
  const out: EntityProfileStateRegistration[] = [];
  for (const [key, account] of Object.entries(rec)) {
    if (typeof account !== 'string' || account.trim().length === 0) {
      fail('INVALID_INPUT', `${label}.${key} must be a string`);
    }
    const code = key.trim().toUpperCase();
    if (!US_STATE_DC.has(code)) continue;
    out.push({ state: code, accountType, accountNumber: account.trim() });
  }
  return out;
}

function firstDefined(party: Record<string, unknown>, root: Record<string, unknown>, key: string): unknown {
  return party[key] !== undefined ? party[key] : root[key];
}

/** Read stateRegistrations, including registrationId and stateTaxIds/payrollAccountIds maps. */
export function readStateRegistrations(party: unknown, root: unknown): readonly EntityProfileStateRegistration[] | undefined {
  const partyObj = asProfileObject(party, 'entity-profile');
  const rootObj = asProfileObject(root, 'entity-profile');
  const listed = firstDefined(partyObj, rootObj, 'stateRegistrations');
  const taxIds = firstDefined(partyObj, rootObj, 'stateTaxIds');
  const payrollIds = firstDefined(partyObj, rootObj, 'payrollAccountIds');
  const rows: EntityProfileStateRegistration[] = [];
  if (listed !== undefined && listed !== null) rows.push(...readRegArray(listed));
  if (taxIds !== undefined && taxIds !== null) rows.push(...mapToRegs(taxIds, 'stateTax', 'stateTaxIds'));
  if (payrollIds !== undefined && payrollIds !== null) {
    rows.push(...mapToRegs(payrollIds, 'payroll', 'payrollAccountIds'));
  }
  return rows.length === 0 ? undefined : rows;
}
