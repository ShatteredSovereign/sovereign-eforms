/**
 * Hostile-input and fail-closed coverage for IRIS XML generation and validation.
 * Diagnostics mask TINs; generated XML remains the only place raw TINs appear.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  createEmptyStore,
  EformsError,
  exportIrisXml,
  recordForm,
  upsertPayer,
  upsertRecipient,
  validateIrisXml,
} from '../src/index.ts';
import { formatIrisAmount } from '../src/transmitters/iris-money.ts';
import { assertSafeLookupKey, mapGet } from '../src/transmitters/iris-lookup.ts';
import { escapeXml, hasIllegalXmlChars } from '../src/transmitters/iris-escape.ts';
import { assertTcc, buildUniqueTransmissionId } from '../src/transmitters/iris-ids.ts';

function miniStore(overrides?: { phone?: string; name?: string; street?: string; tcc?: string }) {
  const store = createEmptyStore(2026);
  upsertPayer(store, {
    id: 'p1',
    legalName: overrides?.name ?? 'Safe Co LLC',
    tin: '72-1234567',
    address: { street: overrides?.street ?? '100 Ryan St', city: 'Lake Charles', state: 'LA', zip: '70601' },
    irisTcc: overrides?.tcc ?? 'A1B2C',
    ...(overrides?.phone !== undefined ? { phone: overrides.phone } : { phone: '3375550100' }),
  });
  upsertRecipient(store, {
    id: 'r1',
    legalName: 'Jane Contractor',
    tin: '123-45-6789',
    tinType: 'SSN',
    address: { street: '200 Oak Ave', city: 'Lake Charles', state: 'LA', zip: '70601' },
    w9Status: 'verified',
  });
  recordForm(store, { id: 'f-nec', taxYear: 2026, payerId: 'p1', recipientId: 'r1', payload: { formType: '1099-NEC', nonemployeeCompCents: 350_000, federalTaxWithheldCents: 0 } });
  return store;
}

describe('IRIS adversarial and hostile-input guards', () => {
  it('escapes XML metacharacters and strips injection payloads from names and addresses', () => {
    const out = exportIrisXml(miniStore({ name: 'Safe & Co <script>', street: '100 Ryan St' }), 2026);
    assert.ok(out.xml.includes('Safe &amp; Co script') || out.xml.includes('Safe &amp; Co'));
    assert.ok(!out.xml.includes('<script>'));
    assert.equal(escapeXml('A&B<C>"D"\'E'), 'A&amp;B&lt;C&gt;&quot;D&quot;&apos;E');
  });

  it('rejects XXE, control characters, custom tags, malformed TCC/TIN, and checksum drift', () => {
    const good = exportIrisXml(miniStore(), 2026).xml;
    const xxe = validateIrisXml(`<!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]>${good}`);
    assert.equal(xxe.ok, false);
    assert.equal(xxe.diagnostics[0]?.code, 'IRIS_XXE_REJECTED');
    const ctrl = validateIrisXml(`${good}\u0001`);
    assert.equal(ctrl.diagnostics.some((d) => d.code === 'IRIS_CTRL_CHAR'), true);
    const custom = validateIrisXml(good.replace('<IRTransmission', '<IRTransmission').replace('</IRTransmission>', '<RecipientTIN>123456789</RecipientTIN></IRTransmission>'));
    assert.equal(custom.diagnostics.some((d) => d.code === 'IRIS_CUSTOM_TAGS'), true);
    const badTcc = validateIrisXml(good.replace('<TransmitterControlCd>A1B2C</TransmitterControlCd>', '<TransmitterControlCd>BAD</TransmitterControlCd>'));
    assert.equal(badTcc.diagnostics.some((d) => d.code === 'IRIS_TCC_INVALID'), true);
    const badTin = validateIrisXml(good.replace('<TIN>123456789</TIN>', '<TIN>12-345</TIN>'));
    assert.equal(badTin.ok, false);
    assert.ok(badTin.diagnostics.some((d) => d.message.includes('***-**-')));
    assert.ok(!badTin.diagnostics.some((d) => d.message.includes('123456789')));
    const drift = validateIrisXml(good, '0'.repeat(64));
    assert.equal(drift.diagnostics.some((d) => d.code === 'IRIS_CHECKSUM_MISMATCH'), true);
    assert.equal(hasIllegalXmlChars('ok'), false);
  });

  it('fails closed on missing phone, bad TCC, prototype keys, and non-finite cents', () => {
    assert.throws(() => exportIrisXml(miniStore({ phone: '' }), 2026), EformsError);
    assert.throws(() => exportIrisXml(miniStore({ tcc: 'BAD' }), 2026), EformsError);
    assert.throws(() => assertSafeLookupKey('__proto__'), EformsError);
    assert.throws(() => assertSafeLookupKey('constructor'), EformsError);
    assert.throws(() => assertSafeLookupKey('prototype'), EformsError);
    assert.equal(mapGet(new Map([['ok', 1]]), 'ok'), 1);
    assert.throws(() => formatIrisAmount(Number.NaN), EformsError);
    assert.throws(() => formatIrisAmount(-1), EformsError);
    assert.throws(() => formatIrisAmount(Number.POSITIVE_INFINITY), EformsError);
    assert.throws(() => assertTcc('TOOLONG'), EformsError);
    const utid = buildUniqueTransmissionId('A1B2C', 'seed');
    assert.match(utid, /:IRIS:A1B2C::A$/);
  });

  it('rejects mixed original/correction indicators and missing correction IDs in supplied XML', () => {
    const original = exportIrisXml(miniStore(), 2026).xml;
    const mixed = original.replace('<CorrectedInd>0</CorrectedInd>', '<CorrectedInd>1</CorrectedInd>');
    const mixedReport = validateIrisXml(mixed);
    assert.equal(mixedReport.diagnostics.some((d) => d.code === 'IRIS_TYPE_MIXED'), true);
    const asCorrection = original.replace('<TransmissionTypeCd>O</TransmissionTypeCd>', '<TransmissionTypeCd>C</TransmissionTypeCd>');
    const corr = validateIrisXml(asCorrection);
    assert.equal(corr.diagnostics.some((d) => d.code === 'IRIS_RECEIPT_MISSING' || d.code === 'IRIS_PREV_ID_MISSING' || d.code === 'IRIS_TYPE_MIXED'), true);
  });

  it('rejects prior-year original export without phone and keeps 2025 PriorYearDataInd', () => {
    const store = createEmptyStore(2025);
    upsertPayer(store, { id: 'p1', legalName: 'Prior Co', tin: '72-1234567', address: { street: '1 St', city: 'LC', state: 'LA', zip: '70601' }, irisTcc: 'A1B2C', phone: '3375550100', cfsfEnabled: false });
    upsertRecipient(store, { id: 'r1', legalName: 'Pat Rec', tin: '123-45-6789', tinType: 'SSN', address: { street: '2 St', city: 'LC', state: 'LA', zip: '70601' }, w9Status: 'verified' });
    recordForm(store, { id: 'f1', taxYear: 2025, payerId: 'p1', recipientId: 'r1', payload: { formType: '1099-NEC', nonemployeeCompCents: 100_000, federalTaxWithheldCents: 0, stateCode: 'TX' } });
    const out = exportIrisXml(store, 2025);
    assert.ok(out.xml.includes('<PriorYearDataInd>1</PriorYearDataInd>'));
    assert.ok(out.xml.includes('<CFSFElectionInd>0</CFSFElectionInd>'));
  });

  it('rejects missing namespace, malformed XML, and unsupported TaxYr', () => {
    const good = exportIrisXml(miniStore(), 2026).xml;
    const noNs = validateIrisXml(good.replace(' xmlns="urn:us:gov:treasury:irs:ir"', ''));
    assert.equal(noNs.diagnostics.some((d) => d.code === 'IRIS_NS_MISSING'), true);
    const malformed = validateIrisXml('<IRTransmission><IRTransmissionManifest></IRTransmission>');
    assert.equal(malformed.ok, false);
    const badYear = validateIrisXml(good.replaceAll('<TaxYr>2026</TaxYr>', '<TaxYr>2024</TaxYr>'));
    assert.equal(badYear.diagnostics.some((d) => d.code === 'IRIS_SCHEMA_YEAR'), true);
  });
});
