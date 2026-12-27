/**
 * Wave 2: structured and single-line entity-profile addresses plus export-iris CLI hints.
 */
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import {
  applyEntityProfile,
  assertIrisXmlValid,
  createEmptyStore,
  EformsError,
  ENTITY_PROFILE_SCHEMA,
  exportIrisXml,
  importEntityProfileFile,
  importEntityProfileValue,
  initStore,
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
const STRING_ADDRESS = '128 Oliver St, Lake Charles, LA 70607';
const STRING_ADDRESS_ZIP4 = '128 Oliver St, Lake Charles, LA 70607-1234';
const ADDRESS_HINT = 'ADDRESS_INVALID: expected street, city, 2-letter state, and 5-digit ZIP';

function buyerProfile(address: unknown, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schemaVersion: ENTITY_PROFILE_SCHEMA,
    legalName: 'Oliver Co LLC',
    ein: RAW_EIN,
    address,
    contact: { phone: '3375550100', email: 'filings@example.com' },
    irisTcc: 'A1B2C',
    fiscalYearEnd: '12-31',
    accountingMethod: 'cash',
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

function seedNec(store: ReturnType<typeof createEmptyStore>): void {
  upsertRecipient(store, {
    id: 'r1', legalName: 'Jane Contractor', tin: '123-45-6789', tinType: 'SSN',
    address: { street: '200 Oak St', city: 'Lake Charles', state: 'LA', zip: '70601' }, w9Status: 'verified',
  });
  recordForm(store, {
    id: 'nec-1', taxYear: 2026, payerId: 'p1', recipientId: 'r1',
    payload: { formType: '1099-NEC', nonemployeeCompCents: 350_000, federalTaxWithheldCents: 0 },
  });
}

function assertNecXml(xml: string, street: string, zip: string): void {
  assertIrisXmlValid(xml);
  assert.ok(xml.includes('Form1099NECDetail'));
  assert.ok(xml.includes(`<TIN>${RAW_EIN_DIGITS}</TIN>`));
  assert.ok(xml.includes(street));
  assert.ok(xml.includes(zip));
  assert.ok(xml.includes('<ContactPhoneNum>3375550100</ContactPhoneNum>'));
}

describe('entity-profile structured and single-line addresses', () => {
  it('accepts canonical line1/postalCode objects and files 1099-NEC IRIS XML', () => {
    const profile = validateEntityProfile(buyerProfile({
      line1: '128 Oliver St', city: 'Lake Charles', state: 'LA', postalCode: '70607', country: 'US',
    }));
    assert.equal(profile.address?.street, '128 Oliver St');
    assert.equal(profile.address?.city, 'Lake Charles');
    assert.equal(profile.address?.state, 'LA');
    assert.equal(profile.address?.zip, '70607');
    assert.equal(profile.phone, '3375550100');
    assert.equal(profile.email, 'filings@example.com');
    const store = createEmptyStore(2026);
    const payer = applyEntityProfile(store, profile);
    assert.equal(payer.phone, '3375550100');
    assert.equal(payer.email, 'filings@example.com');
    seedNec(store);
    const iris = exportIrisXml(store, 2026, { testCd: 'P' });
    assertNecXml(iris.xml, '128 Oliver St', '70607');
  });

  it('parses single-line and ZIP+4 address strings into a filing address', () => {
    const parsed = validateEntityProfile(buyerProfile(STRING_ADDRESS));
    assert.equal(parsed.canonicalAddress?.line1, '128 Oliver St');
    assert.equal(parsed.address?.city, 'Lake Charles');
    assert.equal(parsed.address?.state, 'LA');
    assert.equal(parsed.address?.zip, '70607');
    const zip4 = validateEntityProfile(buyerProfile(STRING_ADDRESS_ZIP4));
    assert.equal(zip4.address?.zip, '70607-1234');
    const store = createEmptyStore(2026);
    importEntityProfileValue(store, buyerProfile(STRING_ADDRESS));
    seedNec(store);
    const iris = exportIrisXml(store, 2026, { testCd: 'P' });
    assertNecXml(iris.xml, '128 Oliver St', '70607');
  });

  it('rejects incomplete addresses with the actionable ADDRESS_INVALID message', () => {
    const store = createEmptyStore(2026);
    assert.throws(
      () => importEntityProfileValue(store, buyerProfile('128 Oliver St')),
      (err: unknown) => err instanceof EformsError && err.code === 'ADDRESS_INVALID' && err.message === ADDRESS_HINT,
    );
    assert.throws(
      () => importEntityProfileValue(store, buyerProfile({ line1: '128 Oliver St' })),
      (err: unknown) => err instanceof EformsError && err.code === 'ADDRESS_INVALID' && err.message === ADDRESS_HINT,
    );
  });
});

describe('CLI and UI export-iris with buyer entity-profile addresses', () => {
  it('imports both address shapes and export-iris writes valid 1099-NEC XML', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sef-addr-cli-'));
    try {
      assert.equal((await capture(['init', '--data-dir', dir, '--year', '2026'])).code, 0);
      const structuredPath = writeJson(dir, buyerProfile({
        line1: '128 Oliver St', city: 'Lake Charles', state: 'LA', postalCode: '70607', country: 'US',
      }), 'structured.json');
      const imported = await capture(['profile', 'import', structuredPath, '--data-dir', dir]);
      assert.equal(imported.code, 0, imported.stderr);
      assert.equal(imported.stdout.includes('3375550100'), true);

      const csvFile = join(dir, 'nec.csv');
      writeFileSync(csvFile, 'recipient_id,legal_name,tin,tin_type,street,city,state,zip,w9_status,form_id,form_type,amount,wages,fed_tax,state_code\nr1,Jane Contractor,123-45-6789,SSN,200 Oak St,Lake Charles,LA,70601,verified,nec-1,1099-NEC,3500.00,0,0,LA\n');
      assert.equal((await capture(['import-csv', '--data-dir', dir, '--payer', 'p1', '--file', csvFile])).code, 0);

      const xmlOut = join(dir, 'iris-structured.xml');
      const exported = await capture(['export-iris', '--data-dir', dir, '--out', xmlOut, '--test', 'P']);
      assert.equal(exported.code, 0, exported.stderr);
      assertNecXml(readFileSync(xmlOut, 'utf8'), '128 Oliver St', '70607');

      const stringPath = writeJson(dir, buyerProfile(STRING_ADDRESS), 'string.json');
      const payer = await capture(['payer', '--data-dir', dir, '--entity-profile', stringPath]);
      assert.equal(payer.code, 0, payer.stderr);
      const xmlString = join(dir, 'iris-string.xml');
      const exportedString = await capture([
        'export-iris', '--data-dir', dir, '--out', xmlString, '--test', 'P', '--entity-profile', stringPath,
      ]);
      assert.equal(exportedString.code, 0, exportedString.stderr);
      assertNecXml(readFileSync(xmlString, 'utf8'), '128 Oliver St', '70607');
      const loaded = loadStore(resolveModuleDataDir(dir));
      assert.equal(loaded.payers[0]?.address.street, '128 Oliver St');
      assert.equal(loaded.payers[0]?.phone, '3375550100');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('names missing --tcc, --phone, and --test in one export-iris hint', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sef-addr-hint-'));
    try {
      assert.equal((await capture(['init', '--data-dir', dir, '--year', '2026'])).code, 0);
      assert.equal((await capture([
        'payer', '--data-dir', dir, '--id', 'p1', '--name', 'CLI Co', '--ein', RAW_EIN,
        '--street', '1 St', '--city', 'LC', '--state', 'LA', '--zip', '70601',
      ])).code, 0);
      const csvFile = join(dir, 'nec.csv');
      writeFileSync(csvFile, 'recipient_id,legal_name,tin,tin_type,street,city,state,zip,w9_status,form_id,form_type,amount,wages,fed_tax,state_code\nr1,Jane,123-45-6789,SSN,2 St,LC,LA,70601,verified,n1,1099-NEC,3000.00,0,0,LA\n');
      assert.equal((await capture(['import-csv', '--data-dir', dir, '--payer', 'p1', '--file', csvFile])).code, 0);
      const missing = await capture(['export-iris', '--data-dir', dir, '--out', join(dir, 'out.xml')]);
      assert.equal(missing.code, 1);
      assert.ok(missing.stderr.includes('--tcc'));
      assert.ok(missing.stderr.includes('--phone'));
      assert.ok(missing.stderr.includes('--test'));
      assert.equal(missing.stderr.includes(RAW_EIN), false);

      const xmlOut = join(dir, 'iris.xml');
      const exported = await capture([
        'export-iris', '--data-dir', dir, '--out', xmlOut, '--tcc', 'A1B2C', '--phone', '3375550100', '--test', 'P',
      ]);
      assert.equal(exported.code, 0, exported.stderr);
      assert.ok(readFileSync(xmlOut, 'utf8').includes('Form1099NECDetail'));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('imports a single-line address through the loopback UI POST', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sef-addr-ui-'));
    try {
      initStore(dir, 2026);
      const { server, url } = await startEformsServer({ dataDir: dir, port: 0, host: '127.0.0.1' });
      try {
        const imported = await fetch(`${url}/api/entity-profile`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(buyerProfile(STRING_ADDRESS)),
        });
        assert.equal(imported.status, 200);
        const summary = await imported.json() as { legalName: string; phone?: string; email?: string };
        assert.equal(summary.legalName, 'Oliver Co LLC');
        assert.equal(summary.phone, '3375550100');
        assert.equal(summary.email, 'filings@example.com');
        const filled = await fetch(`${url}/api/entity-profile`);
        const body = await filled.json() as { payer: { address: { street: string; zip: string } } };
        assert.equal(body.payer.address.street, '128 Oliver St');
        assert.equal(body.payer.address.zip, '70607');
      } finally {
        await new Promise<void>((done) => server.close(() => { done(); }));
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('fails CLI profile import of an incomplete string address with ADDRESS_INVALID', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sef-addr-bad-'));
    try {
      assert.equal((await capture(['init', '--data-dir', dir, '--year', '2026'])).code, 0);
      const path = writeJson(dir, buyerProfile('128 Oliver St'));
      const imported = await capture(['profile', 'import', path, '--data-dir', dir]);
      assert.equal(imported.code, 1);
      assert.ok(imported.stderr.includes('ADDRESS_INVALID'));
      assert.ok(imported.stderr.includes('expected street, city, 2-letter state, and 5-digit ZIP'));
      const store = createEmptyStore(2026);
      const filePath = writeJson(dir, buyerProfile(STRING_ADDRESS), 'ok.json');
      const summary = importEntityProfileFile(store, filePath);
      assert.equal(summary.phone, '3375550100');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
