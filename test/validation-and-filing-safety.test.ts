/**
 * P1/P2 validation and filing-safety: USPS address, TIN, form type, CLI flags,
 * entityType/paymentCategory persistence, non-reportable IRIS exclusion, SMF027.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  assertFormType,
  assertStateCode,
  assertUsZipCode,
  createEmptyStore,
  EformsError,
  exportIrisXml,
  importFormsCsv,
  recordForm,
  runPreflight,
  upsertPayer,
  upsertRecipient,
  validateTin,
} from '../src/index.ts';
import { parseCliArgs } from '../src/cli/args.ts';
import { runCli } from '../src/cli/main.ts';

const US_ADDR = { street: '100 Main St', city: 'Lake Charles', state: 'LA', zip: '70601' };

function seedReportable(tin = '00-0123456') {
  const store = createEmptyStore(2026);
  upsertPayer(store, { id: 'p1', legalName: 'Bayou LLC', tin, address: US_ADDR, irisTcc: 'A1B2C', phone: '3375550100' });
  upsertRecipient(store, { id: 'r1', legalName: 'Jane Doe', tin: '123-45-6789', tinType: 'SSN', address: US_ADDR, w9Status: 'verified' });
  return store;
}

describe('strict payer and recipient address, TIN, and form-type validation', () => {
  it('accepts USPS states, territories, and military codes and rejects typos', () => {
    for (const code of ['LA', 'DC', 'PR', 'VI', 'GU', 'AS', 'MP', 'FM', 'MH', 'PW', 'AA', 'AE', 'AP']) {
      assert.equal(assertStateCode(code), code);
    }
    assert.throws(() => assertStateCode('XX'), (err: unknown) => err instanceof EformsError && err.code === 'ADDRESS_INVALID');
    assert.throws(() => assertStateCode('Louisiana'), EformsError);
    const store = createEmptyStore(2026);
    assert.throws(() => upsertPayer(store, { id: 'p1', legalName: 'Co', tin: '81-2345678', address: { ...US_ADDR, state: 'XX' } }), EformsError);
    assert.throws(() => upsertRecipient(store, { id: 'r1', legalName: 'Jane', tin: '123-45-6789', tinType: 'SSN', address: { ...US_ADDR, state: 'Louisiana' }, w9Status: 'verified' }), EformsError);
  });

  it('enforces ZIP and ZIP+4 and accepts foreign addresses with a country code', () => {
    assert.equal(assertUsZipCode('70601'), '70601');
    assert.equal(assertUsZipCode('70601-1234'), '70601-1234');
    assert.throws(() => assertUsZipCode('706011234'), EformsError);
    assert.throws(() => assertUsZipCode('7060'), EformsError);
    const store = createEmptyStore(2026);
    const foreign = upsertRecipient(store, {
      id: 'r-fr',
      legalName: 'Foreign Payee',
      tin: '123-45-6789',
      tinType: 'SSN',
      address: { street: '10 King St', city: 'Toronto', state: 'ON', zip: 'M5V 1A1', country: 'CA' },
      w9Status: 'verified',
    });
    assert.equal(foreign.address.country, 'CA');
    assert.equal(foreign.address.foreign, true);
    assert.throws(() => upsertPayer(store, { id: 'p-badzip', legalName: 'Co', tin: '81-2345678', address: { ...US_ADDR, zip: '7060' } }), EformsError);
  });

  it('enforces TIN format, prefixes, all-zeros, and entity/TIN pairing', () => {
    assert.equal(validateTin('000123456', 'EIN').valid, true);
    assert.equal(validateTin('000000000', 'EIN').valid, false);
    assert.equal(validateTin('912-70-1234', 'ITIN').valid, true);
    const store = createEmptyStore(2026);
    assert.throws(() => upsertPayer(store, { id: 'p1', legalName: 'Co', tin: '81-234-5678', address: US_ADDR }), EformsError);
    assert.throws(() => upsertPayer(store, { id: 'p2', legalName: 'Co', tin: '00-0000000', address: US_ADDR }), EformsError);
    assert.throws(() => upsertRecipient(store, { id: 'r1', legalName: 'Jane', tin: '666-45-6789', tinType: 'SSN', address: US_ADDR, w9Status: 'verified' }), EformsError);
    assert.throws(() => upsertRecipient(store, { id: 'r2', legalName: 'Jane', tin: '912-70-1234', tinType: 'SSN', address: US_ADDR, w9Status: 'verified' }), EformsError);
    const corp = upsertRecipient(store, { id: 'r3', legalName: 'Corp Inc', tin: '72-7654321', tinType: 'EIN', address: US_ADDR, w9Status: 'verified', entityType: 'c-corp' });
    assert.equal(corp.entityType, 'c-corp');
    assert.throws(() => upsertRecipient(store, { id: 'r4', legalName: 'Jane', tin: '123-45-6789', tinType: 'SSN', address: US_ADDR, w9Status: 'verified', entityType: 'c-corp' }), EformsError);
    assert.throws(() => upsertRecipient(store, { id: 'r5', legalName: 'Corp', tin: '72-7654321', tinType: 'EIN', address: US_ADDR, w9Status: 'verified', entityType: 'individual' }), EformsError);
  });

  it('rejects unknown form types with an actionable diagnostic', () => {
    assert.equal(assertFormType('1099-NEC'), '1099-NEC');
    assert.throws(() => assertFormType('1099-NEC-X'), (err: unknown) => err instanceof EformsError && err.code === 'UNSUPPORTED_FORM_TYPE');
    const store = seedReportable();
    const csv = 'recipient_id,legal_name,tin,tin_type,street,city,state,zip,w9_status,form_id,form_type,amount\nr9,Pat,234-56-7890,SSN,2 St,LC,LA,70601,verified,f-bad,1099-ZZ,100.00\n';
    assert.throws(() => importFormsCsv(store, 'p1', 2026, csv), (err: unknown) => err instanceof EformsError && err.code === 'UNSUPPORTED_FORM_TYPE');
  });
});

describe('CLI, CSV, and IRIS filing-safety guards', () => {
  it('exits non-zero on unknown CLI flags and unexpected positionals', async () => {
    const err: string[] = [];
    assert.equal(await runCli(['init', '--not-a-flag', 'x'], () => undefined, (s) => err.push(s)), 1);
    assert.ok(err.join('').includes('UNKNOWN_CLI_FLAG'));
    assert.throws(() => parseCliArgs(['init', 'stray']), EformsError);
    assert.equal(await runCli(['not-a-command'], () => undefined, (s) => err.push(s)), 1);
  });

  it('rejects silent CSV coercion of tin_type, w9_status, and negative amounts', () => {
    const store = seedReportable();
    const badTin = 'recipient_id,legal_name,tin,tin_type,street,city,state,zip,w9_status,form_id,form_type,amount\nr9,Pat,234-56-7890,VAT,2 St,LC,LA,70601,verified,f1,1099-NEC,100.00\n';
    assert.throws(() => importFormsCsv(store, 'p1', 2026, badTin), EformsError);
    const badW9 = 'recipient_id,legal_name,tin,tin_type,street,city,state,zip,w9_status,form_id,form_type,amount\nr9,Pat,234-56-7890,SSN,2 St,LC,LA,70601,maybe,f1,1099-NEC,100.00\n';
    assert.throws(() => importFormsCsv(store, 'p1', 2026, badW9), EformsError);
    const neg = 'recipient_id,legal_name,tin,tin_type,street,city,state,zip,w9_status,form_id,form_type,amount\nr9,Pat,234-56-7890,SSN,2 St,LC,LA,70601,verified,f1,1099-NEC,-10.00\n';
    assert.throws(() => importFormsCsv(store, 'p1', 2026, neg), EformsError);
  });
});

describe('CPA audit: entityType, reportability exclusion, and SMF027', () => {
  it('persists entityType and paymentCategory so C-corp NEC exemptions fire on stored data', () => {
    const store = seedReportable();
    upsertRecipient(store, {
      id: 'r-corp',
      legalName: 'Acme Inc',
      tin: '72-7654321',
      tinType: 'EIN',
      address: US_ADDR,
      w9Status: 'verified',
      entityType: 'c-corp',
    });
    recordForm(store, {
      id: 'f-corp',
      taxYear: 2026,
      payerId: 'p1',
      recipientId: 'r-corp',
      payload: { formType: '1099-NEC', nonemployeeCompCents: 500_000, federalTaxWithheldCents: 0, paymentCategory: 'general' },
    });
    recordForm(store, {
      id: 'f-atty',
      taxYear: 2026,
      payerId: 'p1',
      recipientId: 'r-corp',
      payload: { formType: '1099-NEC', nonemployeeCompCents: 500_000, federalTaxWithheldCents: 0, paymentCategory: 'attorneys_fees' },
    });
    assert.equal(store.recipients.find((r) => r.id === 'r-corp')?.entityType, 'c-corp');
    const corpForm = store.forms.find((f) => f.id === 'f-corp');
    assert.equal(corpForm?.payload.formType, '1099-NEC');
    assert.equal(corpForm?.payload.formType === '1099-NEC' ? corpForm.payload.paymentCategory : undefined, 'general');
    const pre = runPreflight(store, 2026, 'iris');
    assert.ok(pre.warnings.some((w) => w.code === 'CORP_1099_EXEMPT' && w.entityId === 'f-corp'));
    assert.equal(pre.warnings.some((w) => w.code === 'CORP_1099_EXEMPT' && w.entityId === 'f-atty'), false);
  });

  it('excludes non-reportable NEC forms from IRIS XML unless includeNonReportable is set', () => {
    const store = seedReportable();
    recordForm(store, { id: 'f-ok', taxYear: 2026, payerId: 'p1', recipientId: 'r1', payload: { formType: '1099-NEC', nonemployeeCompCents: 350_000, federalTaxWithheldCents: 0 } });
    recordForm(store, { id: 'f-low', taxYear: 2026, payerId: 'p1', recipientId: 'r1', payload: { formType: '1099-NEC', nonemployeeCompCents: 70_000, federalTaxWithheldCents: 0 } });
    const filtered = exportIrisXml(store, 2026);
    assert.equal(filtered.manifest.formCount, 1);
    assert.equal(filtered.manifest.skippedNonReportableCount, 1);
    assert.ok(filtered.xml.includes('<NonemployeeCompensationAmt>3500.00</NonemployeeCompensationAmt>'));
    assert.ok(!filtered.xml.includes('<NonemployeeCompensationAmt>700.00</NonemployeeCompensationAmt>'));
    const forced = exportIrisXml(store, 2026, { includeNonReportable: true });
    assert.equal(forced.manifest.formCount, 2);
    assert.equal(forced.manifest.skippedNonReportableCount, 0);
    assert.ok(forced.xml.includes('<NonemployeeCompensationAmt>700.00</NonemployeeCompensationAmt>'));
  });

  it('enforces IRS SMF027 for TestCd T and allows production TestCd P', () => {
    const prodTin = seedReportable('81-2345678');
    recordForm(prodTin, { id: 'f-ok', taxYear: 2026, payerId: 'p1', recipientId: 'r1', payload: { formType: '1099-NEC', nonemployeeCompCents: 350_000, federalTaxWithheldCents: 0 } });
    const pre = runPreflight(prodTin, 2026, 'iris');
    assert.ok(pre.warnings.some((w) => w.code === 'SMF027_TEST_TIN' && w.message.includes('SMF027')));
    assert.throws(() => exportIrisXml(prodTin, 2026, { testCd: 'T' }), (err: unknown) => err instanceof EformsError && err.message.includes('SMF027'));
    const production = exportIrisXml(prodTin, 2026, { testCd: 'P' });
    assert.ok(production.xml.includes('<TestCd>P</TestCd>'));
    const testStore = seedReportable('00-0123456');
    recordForm(testStore, { id: 'f-ok', taxYear: 2026, payerId: 'p1', recipientId: 'r1', payload: { formType: '1099-NEC', nonemployeeCompCents: 350_000, federalTaxWithheldCents: 0 } });
    const testOut = exportIrisXml(testStore, 2026, { testCd: 'T' });
    assert.ok(testOut.xml.includes('<TestCd>T</TestCd>'));
    assert.ok(testOut.xml.includes('<TIN>000123456</TIN>'));
  });
});
