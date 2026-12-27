/**
 * Canonical sovereign-accounting entity-profile.v1 handoff: taxIds.ein, nested
 * address, and contact details, with no top-level ein.
 */
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import {
  applyEntityProfile,
  createEmptyStore,
  EformsError,
  ENTITY_PROFILE_SCHEMA,
  exportIrisXml,
  importEntityProfileFile,
  initStore,
  loadEntityProfile,
  loadStore,
  recordForm,
  startEformsServer,
  upsertRecipient,
  validateEntityProfile,
} from '../src/index.ts';
import { runCli } from '../src/cli/main.ts';
import { resolveModuleDataDir } from '../src/module-contract/index.ts';

const RAW_EIN = '81-2345678';
const RAW_EIN_DIGITS = '812345678';

function canonicalAccountingProfile(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schemaVersion: ENTITY_PROFILE_SCHEMA,
    entityId: 'ent-handoff-co',
    legalName: 'Handoff Co LLC',
    dbaName: 'Handoff Co',
    entityType: 's_corp',
    taxIds: { ein: RAW_EIN, ssnLast4: '6789' },
    accountingMethod: 'accrual',
    fiscalYearEnd: '12-31',
    address: {
      line1: '100 Example St',
      city: 'Lake Charles',
      state: 'LA',
      postalCode: '70601',
      country: 'US',
    },
    contact: { phone: '3375550100', email: 'filings@example.com' },
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...extra,
  };
}

function writeJson(dir: string, value: unknown, name = 'entity-profile.json'): string {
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

describe('canonical taxIds.ein entity-profile handoff', () => {
  it('maps taxIds.ein, legalName, nested address, and contact without a top-level ein', () => {
    const raw = canonicalAccountingProfile();
    assert.equal(Object.hasOwn(raw, 'ein'), false);
    const profile = validateEntityProfile(raw);
    assert.equal(profile.ein, RAW_EIN);
    assert.equal(profile.legalName, 'Handoff Co LLC');
    assert.equal(profile.dbaName, 'Handoff Co');
    assert.equal(profile.address?.street, '100 Example St');
    assert.equal(profile.address?.city, 'Lake Charles');
    assert.equal(profile.address?.state, 'LA');
    assert.equal(profile.address?.zip, '70601');
    assert.equal(profile.phone, '3375550100');
    assert.equal(profile.email, 'filings@example.com');
    const store = createEmptyStore(2026);
    const payer = applyEntityProfile(store, profile);
    assert.equal(payer.tin, RAW_EIN_DIGITS);
    assert.equal(payer.legalName, 'Handoff Co LLC');
    assert.equal(payer.dbaName, 'Handoff Co');
    assert.equal(payer.phone, '3375550100');
    assert.equal(payer.email, 'filings@example.com');
  });

  it('keeps legacy flat ein/name/street JSON working', () => {
    const profile = validateEntityProfile({
      schemaVersion: ENTITY_PROFILE_SCHEMA,
      legalName: 'Legacy Payer LLC',
      ein: RAW_EIN,
      street: '200 Oak St',
      city: 'Lafayette',
      state: 'LA',
      zip: '70501',
      phone: '3375550199',
      email: 'legacy@example.com',
    });
    assert.equal(profile.ein, RAW_EIN);
    assert.equal(profile.address?.street, '200 Oak St');
    assert.equal(profile.address?.zip, '70501');
    assert.equal(profile.phone, '3375550199');
  });

  it('accepts street/zip nested aliases on a taxIds-only profile', () => {
    const profile = validateEntityProfile(canonicalAccountingProfile({
      address: { street: '300 Pine St', city: 'Lake Charles', state: 'LA', zip: '70601' },
    }));
    assert.equal(profile.ein, RAW_EIN);
    assert.equal(profile.canonicalAddress?.line1, '300 Pine St');
    assert.equal(profile.address?.zip, '70601');
  });

  it('fails closed when taxIds.ein disagrees with a top-level ein', () => {
    assert.throws(
      () => validateEntityProfile(canonicalAccountingProfile({ ein: '72-1234567' })),
      (err: unknown) => err instanceof EformsError && err.code === 'TIN_INVALID',
    );
    const matched = validateEntityProfile(canonicalAccountingProfile({ ein: RAW_EIN, tin: RAW_EIN_DIGITS }));
    assert.equal(matched.ein, RAW_EIN);
  });

  it('fails closed on non-object taxIds or contact blocks', () => {
    assert.throws(
      () => validateEntityProfile(canonicalAccountingProfile({ taxIds: '81-2345678' })),
      (err: unknown) => err instanceof EformsError && /taxIds/.test(err.message),
    );
    assert.throws(
      () => validateEntityProfile(canonicalAccountingProfile({ contact: 'filings@example.com' })),
      (err: unknown) => err instanceof EformsError && /contact/.test(err.message),
    );
  });

  it('reads nested employer taxIds.ein and contact details', () => {
    const profile = validateEntityProfile({
      schemaVersion: ENTITY_PROFILE_SCHEMA,
      employer: {
        legalName: 'Nested Employer LLC',
        taxIds: { ein: RAW_EIN },
        address: { line1: '100 Ryan St', city: 'Lake Charles', state: 'LA', postalCode: '70601' },
        contact: { phone: '3375550100', email: 'nested@example.com' },
      },
    });
    assert.equal(profile.ein, RAW_EIN);
    assert.equal(profile.phone, '3375550100');
    assert.equal(profile.email, 'nested@example.com');
    assert.equal(profile.address?.street, '100 Ryan St');
  });

  it('masks an invalid taxIds.ein in the error text', () => {
    try {
      validateEntityProfile(canonicalAccountingProfile({ taxIds: { ein: '07-1234567' } }));
      assert.fail('expected invalid taxIds.ein to throw');
    } catch (err) {
      assert.ok(err instanceof EformsError);
      assert.equal(err.message.includes('07-1234567'), false);
      assertNoRawEin(err.message);
    }
  });

  it('imports a taxIds.ein profile and files a 1099-NEC IRIS XML with the exact EIN', () => {
    const dir = mkdtempSync(join(tmpdir(), 'sef-taxids-unit-'));
    try {
      const path = writeJson(dir, canonicalAccountingProfile({ irisTcc: 'A1B2C' }));
      const loaded = loadEntityProfile(path);
      assert.equal(loaded.ein, RAW_EIN);
      const store = createEmptyStore(2026);
      const summary = importEntityProfileFile(store, path);
      assert.equal(summary.maskedTin, '**-***5678');
      assertNoRawEin(JSON.stringify(summary));
      upsertRecipient(store, {
        id: 'r1', legalName: 'Jane Contractor', tin: '123-45-6789', tinType: 'SSN',
        address: { street: '200 Oak St', city: 'Lake Charles', state: 'LA', zip: '70601' }, w9Status: 'verified',
      });
      recordForm(store, {
        id: 'nec-1', taxYear: 2026, payerId: 'p1', recipientId: 'r1',
        payload: { formType: '1099-NEC', nonemployeeCompCents: 350_000, federalTaxWithheldCents: 0 },
      });
      const iris = exportIrisXml(store, 2026, { testCd: 'P' });
      assert.ok(iris.xml.includes(`<TIN>${RAW_EIN_DIGITS}</TIN>`));
      assert.ok(iris.xml.includes('Form1099NECDetail'));
      assert.equal(iris.form1096.payers[0]?.maskedTin, '**-***5678');
      assertNoRawEin(JSON.stringify(iris.form1096));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('CLI and UI load of canonical taxIds.ein profiles', () => {
  it('imports through sef profile import and export-iris with the canonical EIN', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sef-taxids-cli-'));
    try {
      const path = writeJson(dir, canonicalAccountingProfile({ irisTcc: 'A1B2C' }));
      const disk = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
      assert.equal(Object.hasOwn(disk, 'ein'), false);
      assert.equal((disk['taxIds'] as { ein: string }).ein, RAW_EIN);

      assert.equal((await capture(['init', '--data-dir', dir, '--year', '2026'])).code, 0);
      const imported = await capture(['profile', 'import', path, '--data-dir', dir]);
      assert.equal(imported.code, 0, imported.stderr);
      assertNoRawEin(imported.stdout + imported.stderr);
      assert.ok(imported.stdout.includes('**-***5678'));

      const payer = await capture(['payer', '--data-dir', dir, '--entity-profile', path, '--tcc', 'A1B2C']);
      assert.equal(payer.code, 0, payer.stderr);
      assertNoRawEin(payer.stdout + payer.stderr);

      const csvFile = join(dir, 'nec.csv');
      writeFileSync(csvFile, 'recipient_id,legal_name,tin,tin_type,street,city,state,zip,w9_status,form_id,form_type,amount,wages,fed_tax,state_code\nr1,Jane Contractor,123-45-6789,SSN,200 Oak St,Lake Charles,LA,70601,verified,nec-1,1099-NEC,3500.00,0,0,LA\n');
      const importedCsv = await capture(['import-csv', '--data-dir', dir, '--payer', 'p1', '--file', csvFile, '--entity-profile', path]);
      assert.equal(importedCsv.code, 0, importedCsv.stderr);
      assertNoRawEin(importedCsv.stdout + importedCsv.stderr);

      const xmlOut = join(dir, 'iris-2026.xml');
      const exported = await capture(['export-iris', '--data-dir', dir, '--out', xmlOut, '--test', 'P', '--entity-profile', path]);
      assert.equal(exported.code, 0, exported.stderr);
      assertNoRawEin(exported.stdout + exported.stderr);
      const xml = readFileSync(xmlOut, 'utf8');
      assert.ok(xml.includes(`<TIN>${RAW_EIN_DIGITS}</TIN>`));
      assert.ok(xml.includes('Handoff Co LLC'));
      const loaded = loadStore(resolveModuleDataDir(dir));
      assert.equal(loaded.payers[0]?.tin, RAW_EIN_DIGITS);
      assert.equal(loaded.payers[0]?.legalName, 'Handoff Co LLC');
      assert.equal(loaded.forms[0]?.payload.formType, '1099-NEC');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('imports a taxIds.ein profile through the loopback UI POST', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sef-taxids-ui-'));
    try {
      initStore(dir, 2026);
      const { server, url } = await startEformsServer({ dataDir: dir, port: 0, host: '127.0.0.1' });
      try {
        const imported = await fetch(`${url}/api/entity-profile`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(canonicalAccountingProfile()),
        });
        assert.equal(imported.status, 200);
        const summary = await imported.json() as { legalName: string; maskedTin: string; dbaName?: string; phone?: string; email?: string };
        assert.equal(summary.legalName, 'Handoff Co LLC');
        assert.equal(summary.dbaName, 'Handoff Co');
        assert.equal(summary.maskedTin, '**-***5678');
        assert.equal(summary.phone, '3375550100');
        assert.equal(summary.email, 'filings@example.com');
        assertNoRawEin(JSON.stringify(summary));
        const filled = await fetch(`${url}/api/entity-profile`);
        const body = await filled.json() as { payer: { legalName: string; maskedTin: string } };
        assert.equal(body.payer.legalName, 'Handoff Co LLC');
        assert.equal(body.payer.maskedTin, '**-***5678');
      } finally {
        await new Promise<void>((done) => server.close(() => { done(); }));
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
