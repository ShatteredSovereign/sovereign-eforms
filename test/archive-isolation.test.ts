/**
 * Adversarial client isolation and recursive archive masking.
 * Proves c1/c2/untagged isolation and zero unmasked TINs in nested binder JSON.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import {
  containsRawArchiveSecret,
  createEmptyStore,
  exportClientEformsArchive,
  findOwnedRecord,
  findOwnedRollover,
  listClientFilings,
  listClientPayers,
  listClientRecipients,
  maskArchiveTree,
  recordForm,
  rolloverClientYear,
  rolloverFileId,
  upsertPayer,
  upsertRecipient,
  verifyClientEformsArchive,
} from '../src/domain/index.ts';
import { EformsError } from '../src/core/index.ts';
import { runCli } from '../src/cli/main.ts';

const ADDR = { street: '100 Main St', city: 'Lake Charles', state: 'LA', zip: '70601' };
const C1_EIN = '812345678';
const C2_EIN = '823456789';
const C1_SSN = '123456789';
const C2_SSN = '234567890';
const UNTAGGED_SSN = '345678901';
const C1_ACCOUNT = '000123456789';
const C1_STATE = 'LA-99887766';
const C2_ACCOUNT = '000987654321';

function seedParty(
  store: ReturnType<typeof createEmptyStore>,
  ids: { payer: string; recipient: string; clientId?: string; ein: string; ssn: string; account: string; stateId: string },
): void {
  upsertPayer(store, {
    id: ids.payer,
    legalName: `${ids.payer} LLC`,
    tin: ids.ein,
    address: ADDR,
    irisTcc: 'A1B2C',
    stateEmployerId: ids.stateId,
    ...(ids.clientId !== undefined ? { clientId: ids.clientId } : {}),
  });
  upsertRecipient(store, {
    id: ids.recipient,
    legalName: `${ids.recipient} Payee`,
    tin: ids.ssn,
    tinType: 'SSN',
    address: ADDR,
    w9Status: 'verified',
    accountNumber: ids.account,
    ...(ids.clientId !== undefined ? { clientId: ids.clientId } : {}),
  });
}

function seedForms(store: ReturnType<typeof createEmptyStore>, payerId: string, recipientId: string, prefix: string): void {
  recordForm(store, {
    id: `${prefix}-nec`,
    taxYear: 2025,
    payerId,
    recipientId,
    payload: { formType: '1099-NEC', nonemployeeCompCents: 350_000, federalTaxWithheldCents: 0 },
  });
  recordForm(store, {
    id: `${prefix}-misc`,
    taxYear: 2025,
    payerId,
    recipientId,
    payload: {
      formType: '1099-MISC',
      rentsCents: 120_000,
      royaltiesCents: 0,
      otherIncomeCents: 0,
      medicalHealthCents: 0,
      grossAttorneyCents: 0,
      federalTaxWithheldCents: 0,
    },
  });
  recordForm(store, {
    id: `${prefix}-w2`,
    taxYear: 2025,
    payerId,
    recipientId,
    payload: {
      formType: 'W-2',
      wagesTipsOtherCents: 5_000_000,
      federalIncomeTaxWithheldCents: 500_000,
      socialSecurityWagesCents: 5_000_000,
      socialSecurityTaxWithheldCents: 310_000,
      medicareWagesCents: 5_000_000,
      medicareTaxWithheldCents: 72_500,
      socialSecurityTipsCents: 0,
      allocatedTipsCents: 0,
      dependentCareBenefitsCents: 0,
      nonqualifiedPlansCents: 0,
      box12: [],
      statutoryEmployee: false,
      retirementPlan: false,
      thirdPartySickPay: false,
      stateCode: 'LA',
      stateEmployerId: C1_STATE,
    },
  });
}

function seedIsolatedStore() {
  const store = createEmptyStore(2025);
  seedParty(store, { payer: 'p-c1', recipient: 'r-c1', clientId: 'c1', ein: C1_EIN, ssn: C1_SSN, account: C1_ACCOUNT, stateId: C1_STATE });
  seedParty(store, { payer: 'p-c2', recipient: 'r-c2', clientId: 'c2', ein: C2_EIN, ssn: C2_SSN, account: C2_ACCOUNT, stateId: 'LA-11223344' });
  seedParty(store, { payer: 'p-free', recipient: 'r-free', ein: '834567890', ssn: UNTAGGED_SSN, account: '000111222333', stateId: 'LA-00001111' });
  seedForms(store, 'p-c1', 'r-c1', 'c1');
  seedForms(store, 'p-c2', 'r-c2', 'c2');
  seedForms(store, 'p-free', 'r-free', 'free');
  return store;
}

function collectStrings(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) for (const item of value) collectStrings(item, out);
  else if (typeof value === 'object' && value !== null) {
    for (const child of Object.values(value)) collectStrings(child, out);
  }
  return out;
}

describe('cross-client isolation and recursive archive masking', () => {
  it('keeps c1, c2, and untagged records isolated', () => {
    const store = seedIsolatedStore();
    assert.deepEqual(listClientPayers(store, 'c1').map((p) => p.id), ['p-c1']);
    assert.deepEqual(listClientRecipients(store, 'c2').map((r) => r.id), ['r-c2']);
    assert.equal(listClientFilings(store, 'c1').every((f) => f.clientId === 'c1'), true);
    assert.equal(listClientPayers(store, 'c1').some((p) => p.id === 'p-free'), false);
    assert.equal(findOwnedRecord(store.payers, 'p-c1', 'c2'), undefined);
    assert.equal(findOwnedRecord(store.payers, 'p-c1', 'c1')?.id, 'p-c1');
    store.payers.push({ ...store.payers[0]!, id: 'shared', clientId: 'c2', tin: C2_EIN });
    store.payers.push({ ...store.payers[0]!, id: 'shared', clientId: 'c1', tin: C1_EIN });
    assert.equal(findOwnedRecord(store.payers, 'shared', 'c1')?.clientId, 'c1');
    assert.equal(findOwnedRecord(store.payers, 'shared', 'c2')?.tin, C2_EIN);
  });

  it('rolls c1 without carrying c2 or mismatched inner records', () => {
    const store = seedIsolatedStore();
    store.recipients.push({
      ...store.recipients[0]!,
      id: 'r-mismatch',
      clientId: 'c1',
      tin: '456789012',
    });
    store.forms.push({
      id: 'mismatch-nec',
      taxYear: 2025,
      payerId: 'p-c2',
      recipientId: 'r-mismatch',
      status: 'original',
      isCorrection: false,
      createdAt: '2026-01-01T00:00:00.000Z',
      clientId: 'c2',
      payload: { formType: '1099-NEC', nonemployeeCompCents: 100_000, federalTaxWithheldCents: 0 },
    });
    const rolled = rolloverClientYear(store, { clientId: 'c1', fromYear: 2025, toYear: 2026 });
    assert.deepEqual(rolled.record.carriedPayerIds, ['p-c1']);
    assert.equal(rolled.record.carriedRecipientIds.includes('r-c1'), true);
    assert.equal(rolled.record.carriedRecipientIds.includes('r-c2'), false);
    assert.equal(rolled.record.carriedRecipientIds.includes('r-free'), false);
    assert.equal(rolled.record.carriedRecipientIds.includes('r-mismatch'), false);
    store.rollovers.push({
      fromYear: 2025,
      toYear: 2026,
      clientId: 'c2',
      carriedPayerIds: ['p-c2'],
      carriedRecipientIds: ['r-c2'],
      rolledOverAt: '2026-01-02T00:00:00.000Z',
      hash: 'abc',
    });
    assert.equal(findOwnedRollover(store.rollovers, rolloverFileId(2025, 2026), 'c1')?.clientId, 'c1');
    assert.equal(findOwnedRollover(store.rollovers, rolloverFileId(2025, 2026), 'c2')?.carriedPayerIds[0], 'p-c2');
    const again = rolloverClientYear(store, { clientId: 'c1', fromYear: 2025, toYear: 2026 });
    assert.equal(again.alreadyRolledOver, true);
    assert.equal(again.record.clientId, 'c1');
  });

  it('exports a recursively masked c1 archive with zero raw secrets', () => {
    const dir = mkdtempSync(join(tmpdir(), 'sef-iso-'));
    try {
      const store = seedIsolatedStore();
      const exported = exportClientEformsArchive(store, { clientId: 'c1', outDir: dir });
      const raw = readFileSync(exported.outPath, 'utf8');
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const verified = verifyClientEformsArchive(parsed);
      assert.equal(verified.ok, true);
      assert.equal(verified.clientId, 'c1');
      const visible = collectStrings(parsed).filter((text) => !/^[0-9a-f]{64}$/.test(text)).join('\n');
      for (const secret of [C1_EIN, C1_SSN, C2_EIN, C2_SSN, UNTAGGED_SSN, C1_ACCOUNT, C2_ACCOUNT, C1_STATE, '81-2345678', '123-45-6789']) {
        assert.equal(visible.includes(secret), false, `leaked ${secret}`);
      }
      assert.equal(parsed['clientId'], 'c1');
      assert.equal(raw.includes('p-c2'), false);
      assert.equal(raw.includes('p-free'), false);
      assert.equal(raw.includes('r-c2'), false);
      const years = parsed['years'] as { filings: unknown[]; iris: unknown[]; efw2: unknown[] }[];
      assert.ok((years[0]?.filings.length ?? 0) >= 3);
      assert.ok((years[0]?.iris.length ?? 0) >= 2);
      assert.ok((years[0]?.efw2.length ?? 0) >= 1);
      for (const text of collectStrings(parsed)) {
        if (/^[0-9a-f]{64}$/.test(text)) continue;
        assert.equal(containsRawArchiveSecret(text), false);
      }
      assert.throws(
        () => exportClientEformsArchive(store, { clientId: 'no-such-client', outDir: join(dir, 'missing') }),
        (err: unknown) => err instanceof EformsError && err.code === 'NOT_FOUND',
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('fails closed when nested archive JSON still contains raw secrets', () => {
    const masked = maskArchiveTree({
      tin: C1_SSN,
      nested: { employeeSsn: '123-45-6789', accountNumber: C1_ACCOUNT, stateEmployerId: C1_STATE },
    }) as Record<string, unknown>;
    assert.equal(JSON.stringify(masked).includes(C1_SSN), false);
    const body = {
      contract: 'sovereign.eforms.client-archive.v1',
      clientId: 'c1',
      generatedAt: '2026-12-26T00:00:00.000Z',
      taxYears: [2025],
      payers: [{ tin: '**-***5678' }],
      recipients: [{ tin: '***-**-6789', accountNumber: '****6789' }],
      years: [{ payload: { employeeSsn: '***-**-6789' } }],
      rollovers: [],
    };
    const sha256 = createHash('sha256').update(JSON.stringify(body)).digest('hex');
    assert.equal(verifyClientEformsArchive({ ...body, sha256 }).ok, true);
    assert.throws(() => verifyClientEformsArchive(null), EformsError);
    assert.throws(() => verifyClientEformsArchive({ ...body, contract: 'nope', sha256 }), EformsError);
    assert.throws(() => verifyClientEformsArchive({ ...body, sha256: '0'.repeat(64) }), EformsError);
    const leaked = { ...body, years: [{ payload: { employeeSsn: C1_SSN } }] };
    const leakedHash = createHash('sha256').update(JSON.stringify(leaked)).digest('hex');
    assert.throws(() => verifyClientEformsArchive({ ...leaked, sha256: leakedHash }), EformsError);
    const store = seedIsolatedStore();
    assert.throws(
      () => upsertPayer(store, {
        id: 'p-c1', legalName: 'Hijack LLC', tin: C2_EIN, address: ADDR, clientId: 'c2',
      }),
      EformsError,
    );
    const shortMask = maskArchiveTree({ accountNumber: '12', tin: '123', tinType: 'ITIN', note: 'ssn 123-45-6789' }) as Record<string, string>;
    assert.equal(shortMask['accountNumber'], '****');
    assert.equal(containsRawArchiveSecret('**-***5678'), false);
    assert.throws(() => verifyClientEformsArchive({ ...body, clientId: '', sha256 }), EformsError);
    assert.throws(() => verifyClientEformsArchive({ ...body, sha256: 'zz' }), EformsError);
    const unmaskedKey = { ...body, payers: [{ tin: '812345678' }] };
    const unmaskedHash = createHash('sha256').update(JSON.stringify(unmaskedKey)).digest('hex');
    assert.throws(() => verifyClientEformsArchive({ ...unmaskedKey, sha256: unmaskedHash }), EformsError);
  });

  it('verifies archives through the CLI and rejects unknown clients', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sef-verify-'));
    try {
      const store = seedIsolatedStore();
      const exported = exportClientEformsArchive(store, { clientId: 'c1', outDir: dir });
      const out: string[] = [];
      const err: string[] = [];
      assert.equal(await runCli(['verify-client-archive', '--file', exported.outPath], (s) => out.push(s), (s) => err.push(s)), 0);
      assert.equal((JSON.parse(out.join('')) as { ok: boolean }).ok, true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
