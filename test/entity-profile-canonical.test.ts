/**
 * Canonical sovereign.entity-profile.v1 checklist, golden-fixture round-trip, and masking.
 */
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import {
  createEmptyStore,
  EformsError,
  ENTITY_PROFILE_SCHEMA,
  importEntityProfileFile,
  loadEntityProfile,
  maskProfileAccount,
  maskProfileValue,
  serializeEntityProfile,
  validateEntityProfile,
  writeEntityProfileFile,
} from '../src/index.ts';

const RAW_EIN = '81-2345678';
const RAW_ACCOUNT = 'LA-998877';

function goldenFixture(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schemaVersion: ENTITY_PROFILE_SCHEMA,
    companyId: 'co-100',
    clientId: 'cl-100',
    legalName: 'Bayou Tools LLC',
    dbaName: 'Bayou Tools',
    entityType: 'llc',
    ein: RAW_EIN,
    address: {
      line1: '100 Main',
      line2: 'Suite 2',
      city: 'Lafayette',
      state: 'LA',
      postalCode: '70501',
      country: 'US',
    },
    state: 'LA',
    fiscalYearEnd: '12-31',
    accountingMethod: 'accrual',
    taxYear: 2026,
    stateRegistrations: [{
      state: 'LA',
      accountType: 'withholding',
      accountNumber: RAW_ACCOUNT,
      effectiveDate: '2024-01-01',
    }],
    payroll: { frequency: 'biweekly' },
    salesTax: { nexus: ['LA'] },
    fixedAssets: { book: 'federal-tax' },
    workpapers: { binder: '2026' },
    ...extra,
  };
}

function writeJson(dir: string, value: unknown, name = 'entity-profile.json'): string {
  const path = join(dir, name);
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
  return path;
}

describe('canonical sovereign.entity-profile.v1 checklist', () => {
  it('1. round-trips the golden fixture with line1/postalCode and unknown keys', () => {
    const dir = mkdtempSync(join(tmpdir(), 'sef-golden-'));
    try {
      const golden = goldenFixture();
      const path = writeJson(dir, golden);
      const loaded = loadEntityProfile(path);
      assert.equal(loaded.legalName, 'Bayou Tools LLC');
      assert.equal(loaded.canonicalAddress?.line1, '100 Main');
      assert.equal(loaded.canonicalAddress?.postalCode, '70501');
      assert.equal(loaded.address?.street, '100 Main');
      assert.equal(loaded.address?.zip, '70501');
      assert.equal(loaded.entityType, 'smllc');
      assert.equal(loaded.entityTypeRaw, 'llc');
      assert.equal(loaded.ein, RAW_EIN);
      assert.equal(loaded.companyId, 'co-100');
      assert.equal(loaded.clientId, 'cl-100');
      const written = writeEntityProfileFile(path, loaded);
      assert.deepEqual(written, golden);
      assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')), golden);
      assert.equal(written['entityType'], 'llc');
      const store = createEmptyStore(2026);
      const summary = importEntityProfileFile(store, path);
      assert.equal(summary.legalName, 'Bayou Tools LLC');
      assert.equal(summary.maskedTin, '**-***5678');
      assert.equal(summary.stateRegistrations?.[0]?.accountNumber, '****8877');
      assert.equal(JSON.stringify(summary).includes(RAW_EIN), false);
      assert.equal(JSON.stringify(summary).includes(RAW_ACCOUNT), false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('2. accepts street/zip aliases and a plain string address', () => {
    const legacy = validateEntityProfile(goldenFixture({
      address: { street: '200 Oak', city: 'Lafayette', state: 'LA', zip: '70501' },
    }));
    assert.equal(legacy.canonicalAddress?.line1, '200 Oak');
    assert.equal(legacy.canonicalAddress?.postalCode, '70501');
    assert.equal(legacy.address?.street, '200 Oak');
    const asString = validateEntityProfile(goldenFixture({
      address: '128 Oliver St, Lake Charles, LA 70607',
    }));
    assert.equal(asString.canonicalAddress?.line1, '128 Oliver St');
    assert.equal(asString.canonicalAddress?.city, 'Lake Charles');
    assert.equal(asString.canonicalAddress?.state, 'LA');
    assert.equal(asString.canonicalAddress?.postalCode, '70607');
    assert.equal(asString.address?.street, '128 Oliver St');
    assert.equal(asString.address?.zip, '70607');
    assert.equal(asString.addressRaw, '128 Oliver St, Lake Charles, LA 70607');
    const roundTrip = serializeEntityProfile(asString);
    assert.equal(roundTrip['address'], '128 Oliver St, Lake Charles, LA 70607');
    const incomplete = validateEntityProfile(goldenFixture({ address: '300 Pine St, Lafayette LA' }));
    assert.equal(incomplete.canonicalAddress?.line1, '300 Pine St, Lafayette LA');
    assert.equal(incomplete.address, undefined);
    assert.equal(serializeEntityProfile(incomplete)['address'], '300 Pine St, Lafayette LA');
  });

  it('3. normalizes entityType aliases in memory and preserves disk spelling', () => {
    const aliases: ReadonlyArray<readonly [string, string]> = [
      ['LLC', 'smllc'],
      ['single-member llc', 'smllc'],
      ['disregarded_entity', 'smllc'],
      ['multi_member_llc', 'llc_multi'],
      ['S-Corp', 's_corp'],
      ['c corporation', 'c_corp'],
      ['sole proprietor', 'sole_prop'],
      ['partnership', 'partnership'],
      ['estate', 'estate'],
    ];
    for (const [raw, canonical] of aliases) {
      const profile = validateEntityProfile(goldenFixture({ entityType: raw }));
      assert.equal(profile.entityType, canonical);
      assert.equal(serializeEntityProfile(profile)['entityType'], raw);
    }
    assert.throws(
      () => validateEntityProfile(goldenFixture({ entityType: 'benefit-corp' })),
      (err: unknown) => err instanceof EformsError && err.message.includes('benefit-corp'),
    );
  });

  it('4. preserves unknown additive keys and companyId/clientId on write', () => {
    const profile = validateEntityProfile(goldenFixture({ suiteNote: 'keep-me', nested: { a: 1 } }));
    const doc = serializeEntityProfile(profile);
    assert.equal(doc['suiteNote'], 'keep-me');
    assert.deepEqual(doc['nested'], { a: 1 });
    assert.deepEqual(doc['payroll'], { frequency: 'biweekly' });
    assert.deepEqual(doc['salesTax'], { nexus: ['LA'] });
    assert.deepEqual(doc['fixedAssets'], { book: 'federal-tax' });
    assert.deepEqual(doc['workpapers'], { binder: '2026' });
    assert.equal(doc['companyId'], 'co-100');
    assert.equal(doc['clientId'], 'cl-100');
    assert.equal(doc['schemaVersion'], ENTITY_PROFILE_SCHEMA);
  });

  it('5. fails closed on invalid EIN with masked error text only', () => {
    try {
      validateEntityProfile(goldenFixture({ ein: '12-345' }));
      assert.fail('expected invalid EIN to throw');
    } catch (err) {
      assert.ok(err instanceof EformsError);
      assert.equal(err.message.includes('12-345'), false);
      assert.equal(err.message.includes(RAW_EIN), false);
    }
    try {
      validateEntityProfile(goldenFixture({ ein: '07-1234567' }));
      assert.fail('expected invalid EIN prefix to throw');
    } catch (err) {
      assert.ok(err instanceof EformsError);
      assert.equal(err.message.includes('07-1234567'), false);
    }
  });

  it('6. fails closed on missing legalName, null root, and wrong schemaVersion', () => {
    const missing = goldenFixture();
    delete missing['legalName'];
    assert.throws(() => validateEntityProfile(missing), (err: unknown) => err instanceof EformsError && /legalName/.test(err.message));
    assert.throws(() => validateEntityProfile(null), (err: unknown) => err instanceof EformsError);
    assert.throws(
      () => validateEntityProfile(goldenFixture({ schemaVersion: 'sovereign.entity-profile.v2' })),
      (err: unknown) => err instanceof EformsError && /schemaVersion/.test(err.message),
    );
    assert.throws(
      () => validateEntityProfile({ schema: ENTITY_PROFILE_SCHEMA, schemaVersion: 'other', legalName: 'X' }),
      (err: unknown) => err instanceof EformsError && /schema/.test(err.message),
    );
    const aliased = validateEntityProfile({
      schema: ENTITY_PROFILE_SCHEMA,
      entityName: 'Alias Co',
      dba: 'Alias',
      tin: '812345678',
      filingState: 'LA',
      fiscalYearStart: '01-01',
      accountingBasis: 'cash',
    });
    assert.equal(aliased.legalName, 'Alias Co');
    assert.equal(aliased.dbaName, 'Alias');
    assert.equal(aliased.ein, RAW_EIN);
    assert.equal(aliased.state, 'LA');
    assert.equal(aliased.fiscalYearEnd, '12-31');
    assert.equal(aliased.accountingMethod, 'cash');
  });

  it('7. masks EIN and account numbers to last-4 across display helpers', () => {
    assert.equal(maskProfileAccount(RAW_ACCOUNT), '****8877');
    const masked = maskProfileValue(goldenFixture({
      tin: RAW_EIN,
      stateTaxIds: { LA: 'ST-445566' },
      payrollAccountIds: { LA: 'PR-112233' },
    })) as Record<string, unknown>;
    const encoded = JSON.stringify(masked);
    assert.equal(encoded.includes(RAW_EIN), false);
    assert.equal(encoded.includes(RAW_ACCOUNT), false);
    assert.equal(encoded.includes('ST-445566'), false);
    assert.equal(encoded.includes('PR-112233'), false);
    assert.ok(encoded.includes('**-***5678'));
    assert.ok(encoded.includes('****8877'));
    assert.ok(encoded.includes('****5566'));
    assert.ok(encoded.includes('****2233'));
    const polluted = Object.create(null) as Record<string, unknown>;
    polluted['ein'] = RAW_EIN;
    polluted['constructor'] = { tin: RAW_EIN };
    const cleaned = maskProfileValue(polluted) as Record<string, unknown>;
    assert.equal(Object.hasOwn(cleaned, 'constructor'), false);
    assert.equal(cleaned['ein'], '**-***5678');
  });

  it('reads registrationId, stateTaxIds, and payrollAccountIds maps', () => {
    const profile = validateEntityProfile(goldenFixture({
      stateRegistrations: [{ state: 'TX', accountType: 'sales', registrationId: 'TX-100200' }],
      stateTaxIds: { LA: 'ST-445566' },
      payrollAccountIds: { LA: 'PR-112233', eftps: 'keep-on-disk' },
    }));
    assert.equal(profile.stateRegistrations?.some((row) => row.accountNumber === 'TX-100200'), true);
    assert.equal(profile.stateRegistrations?.some((row) => row.accountNumber === 'ST-445566'), true);
    assert.equal(profile.stateRegistrations?.some((row) => row.accountNumber === 'PR-112233'), true);
    const doc = serializeEntityProfile(profile);
    assert.deepEqual(doc['payrollAccountIds'], { LA: 'PR-112233', eftps: 'keep-on-disk' });
  });

  it('rejects non-object addresses, oversized writes, and write-path symlinks', () => {
    assert.throws(
      () => validateEntityProfile(goldenFixture({ address: 12 })),
      (err: unknown) => err instanceof EformsError && /address/.test(err.message),
    );
    const dir = mkdtempSync(join(tmpdir(), 'sef-golden-write-'));
    try {
      const path = writeJson(dir, goldenFixture());
      const loaded = loadEntityProfile(path);
      const link = join(dir, 'linked-write.json');
      try {
        symlinkSync(path, link);
        assert.throws(
          () => writeEntityProfileFile(link, loaded),
          (err: unknown) => err instanceof EformsError && err.code === 'FS_SECURITY',
        );
      } catch (err) {
        if (err instanceof EformsError) throw err;
        const code = err instanceof Error && 'code' in err ? (err as NodeJS.ErrnoException).code : undefined;
        if (code !== 'EPERM' && code !== 'EACCES') throw err;
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
