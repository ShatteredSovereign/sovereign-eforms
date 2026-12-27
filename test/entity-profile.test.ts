/**
 * Effortless Setup: sovereign.entity-profile.v1 import, auto-fill, and fail-closed guards.
 */
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import {
  applyEntityProfile,
  buildW3Summary,
  createEmptyStore,
  EformsError,
  ENTITY_PROFILE_MAX_BYTES,
  ENTITY_PROFILE_SCHEMA,
  exportIrisXml,
  importEntityProfileFile,
  loadStore,
  maskProfileText,
  recordForm,
  upsertRecipient,
  validateEntityProfile,
} from '../src/index.ts';
import { runCli } from '../src/cli/main.ts';
import { resolveModuleDataDir } from '../src/module-contract/index.ts';

const RAW_EIN = '81-2345678';
const RAW_EIN_DIGITS = '812345678';

function validProfile(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schemaVersion: ENTITY_PROFILE_SCHEMA,
    legalName: 'Infinite Systems LLC',
    dbaName: 'Sovereign eForms',
    ein: RAW_EIN,
    address: { street: '100 Main St', city: 'Lake Charles', state: 'LA', zip: '70601' },
    phone: '3375550100',
    email: 'filings@example.com',
    payerId: 'p1',
    irisTcc: 'A1B2C',
    ...overrides,
  };
}

function writeProfile(dir: string, value: unknown, name = 'entity-profile.json'): string {
  const path = join(dir, name);
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
  return path;
}

async function capture(argv: readonly string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  const out: string[] = [];
  const err: string[] = [];
  const code = await runCli(argv, (s) => out.push(s), (s) => err.push(s));
  return { code, stdout: out.join(''), stderr: err.join('') };
}

function assertNoRawEin(text: string): void {
  assert.equal(text.includes(RAW_EIN), false);
  assert.equal(text.includes(RAW_EIN_DIGITS), false);
}

describe('sovereign.entity-profile.v1 importer', () => {
  it('imports a valid profile and auto-fills 1099 / W-2 / 1096 / W-3 payer metadata', () => {
    const dir = mkdtempSync(join(tmpdir(), 'sef-profile-'));
    try {
      const path = writeProfile(dir, validProfile());
      const store = createEmptyStore(2026);
      const summary = importEntityProfileFile(store, path);
      assert.equal(summary.ok, true);
      assert.equal(summary.payerId, 'p1');
      assert.equal(summary.legalName, 'Infinite Systems LLC');
      assert.equal(summary.dbaName, 'Sovereign eForms');
      assert.equal(summary.email, 'filings@example.com');
      assert.equal(summary.maskedTin, '**-***5678');
      assertNoRawEin(JSON.stringify(summary));

      const payer = store.payers[0];
      assert.equal(payer?.legalName, 'Infinite Systems LLC');
      assert.equal(payer?.dbaName, 'Sovereign eForms');
      assert.equal(payer?.tin, RAW_EIN_DIGITS);
      assert.equal(payer?.phone, '3375550100');
      assert.equal(payer?.email, 'filings@example.com');
      assert.equal(payer?.address.city, 'Lake Charles');

      upsertRecipient(store, {
        id: 'r1', legalName: 'Jane Contractor', tin: '123-45-6789', tinType: 'SSN',
        address: { street: '200 Oak St', city: 'Lake Charles', state: 'LA', zip: '70601' }, w9Status: 'verified',
      });
      upsertRecipient(store, {
        id: 'e1', legalName: 'John Employee', tin: '234-56-7890', tinType: 'SSN',
        address: { street: '300 Pine St', city: 'Lake Charles', state: 'LA', zip: '70601' }, w9Status: 'verified',
      });
      recordForm(store, { id: 'nec-1', taxYear: 2026, payerId: 'p1', recipientId: 'r1', payload: { formType: '1099-NEC', nonemployeeCompCents: 350_000, federalTaxWithheldCents: 0 } });
      recordForm(store, {
        id: 'w2-1', taxYear: 2026, payerId: 'p1', recipientId: 'e1',
        payload: {
          formType: 'W-2', wagesTipsOtherCents: 8_500_000, federalIncomeTaxWithheldCents: 1_200_000,
          socialSecurityWagesCents: 8_500_000, socialSecurityTaxWithheldCents: 527_000,
          medicareWagesCents: 8_500_000, medicareTaxWithheldCents: 123_250,
          socialSecurityTipsCents: 0, allocatedTipsCents: 0, dependentCareBenefitsCents: 0, nonqualifiedPlansCents: 0,
          box12: [], statutoryEmployee: false, retirementPlan: false, thirdPartySickPay: false,
          stateCode: 'LA', stateWagesCents: 8_500_000, stateIncomeTaxCents: 255_000,
        },
      });
      const iris = exportIrisXml(store, 2026, { testCd: 'P' });
      assert.equal(iris.form1096.payers[0]?.legalName, 'Infinite Systems LLC');
      assert.equal(iris.form1096.payers[0]?.maskedTin, '**-***5678');
      assertNoRawEin(JSON.stringify(iris.form1096));
      const w3 = buildW3Summary(store, 'p1', 2026);
      assert.equal(w3.w2Count, 1);
      assert.equal(w3.payerId, 'p1');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('accepts nested employer metadata and applyEntityProfile fills the store', () => {
    const store = createEmptyStore(2026);
    const profile = validateEntityProfile({
      schemaVersion: ENTITY_PROFILE_SCHEMA,
      employer: {
        legalName: 'Bayou Services LLC',
        ein: '72-1234567',
        street: '100 Ryan St',
        city: 'Lake Charles',
        state: 'LA',
        zip: '70601',
        phone: '3375550100',
      },
    });
    const payer = applyEntityProfile(store, profile);
    assert.equal(payer.id, 'p1');
    assert.equal(payer.legalName, 'Bayou Services LLC');
    assert.equal(payer.tin, '721234567');
  });

  it('rejects symlinks, oversized files, pollution keys, and unknown schemaVersion', () => {
    const dir = mkdtempSync(join(tmpdir(), 'sef-profile-bad-'));
    try {
      const store = createEmptyStore(2026);
      const good = writeProfile(dir, validProfile());
      const link = join(dir, 'linked-profile.json');
      try {
        symlinkSync(good, link);
        assert.throws(() => importEntityProfileFile(store, link), (err: unknown) => err instanceof EformsError && err.code === 'FS_SECURITY');
      } catch (err) {
        if (err instanceof EformsError) throw err;
        const code = err instanceof Error && 'code' in err ? (err as NodeJS.ErrnoException).code : undefined;
        if (code !== 'EPERM' && code !== 'EACCES') throw err;
      }

      const huge = join(dir, 'huge.json');
      writeFileSync(huge, `{"pad":"${'x'.repeat(ENTITY_PROFILE_MAX_BYTES)}"}\n`);
      assert.throws(() => importEntityProfileFile(store, huge), (err: unknown) => err instanceof EformsError && err.code === 'FS_SECURITY');

      assert.throws(
        () => validateEntityProfile(JSON.parse('{"schemaVersion":"sovereign.entity-profile.v1","constructor":{"prototype":{"polluted":true}}}')),
        (err: unknown) => err instanceof EformsError,
      );
      assert.throws(
        () => validateEntityProfile({ schemaVersion: 'sovereign.entity-profile.v2', legalName: 'X', ein: RAW_EIN, address: { street: '1', city: 'LC', state: 'LA', zip: '70601' } }),
        (err: unknown) => err instanceof EformsError && /schemaVersion/.test(err.message),
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('masks EIN/TIN values in validation errors and helper text', () => {
    const masked = maskProfileText(`bad ein ${RAW_EIN} and ${RAW_EIN_DIGITS} and 123-45-6789`);
    assertNoRawEin(masked);
    assert.equal(masked.includes('123-45-6789'), false);
    assert.ok(masked.includes('**-***5678'));
    try {
      validateEntityProfile(validProfile({ ein: '07-1234567' }));
      assert.fail('expected invalid EIN to throw');
    } catch (err) {
      assert.ok(err instanceof EformsError);
      assertNoRawEin(err.message);
      assert.equal(err.message.includes('07-1234567'), false);
    }
  });
});

describe('sef profile import and --entity-profile', () => {
  it('imports through sef profile import and auto-fills sef payer', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sef-profile-cli-'));
    try {
      const path = writeProfile(dir, validProfile());
      assert.equal((await capture(['init', '--data-dir', dir, '--year', '2026'])).code, 0);
      const imported = await capture(['profile', 'import', path, '--data-dir', dir]);
      assert.equal(imported.code, 0, imported.stderr);
      assertNoRawEin(imported.stdout + imported.stderr);
      assert.ok(imported.stdout.includes('**-***5678'));

      const payer = await capture(['payer', '--data-dir', dir, '--entity-profile', path, '--tcc', 'A1B2C']);
      assert.equal(payer.code, 0, payer.stderr);
      assertNoRawEin(payer.stdout + payer.stderr);
      const loaded = loadStore(resolveModuleDataDir(dir));
      assert.equal(loaded.payers[0]?.legalName, 'Infinite Systems LLC');
      assert.equal(loaded.payers[0]?.email, 'filings@example.com');

      const viaFlag = await capture(['profile', 'import', '--file', path, '--data-dir', dir, '--id', 'p1']);
      assert.equal(viaFlag.code, 0, viaFlag.stderr);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('fails closed on CLI profile errors without printing a raw EIN', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sef-profile-cli-bad-'));
    try {
      assert.equal((await capture(['init', '--data-dir', dir, '--year', '2026'])).code, 0);
      const path = writeProfile(dir, validProfile({ schemaVersion: 'nope', ein: RAW_EIN }));
      const res = await capture(['profile', 'import', path, '--data-dir', dir]);
      assert.equal(res.code, 1);
      assertNoRawEin(res.stdout + res.stderr);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
