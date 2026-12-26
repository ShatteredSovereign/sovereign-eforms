/**
 * Pub 5718 IRIS A2A XML: official envelope, all supported 1099/1098 forms,
 * CF/SF state blocks, Form 1096 tie-out, and Original/Correction/Void/Replacement.
 * CPA REVIEW ITEM: local structural validation is not live IRS ATS/XSD certification.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  correctForm,
  createEmptyStore,
  EformsError,
  exportIrisXml,
  IRIS_NS,
  IRIS_SCHEMA_VERSION,
  irisSchemaPinForYear,
  recordForm,
  upsertPayer,
  upsertRecipient,
  validateIrisXml,
  voidForm,
} from '../src/index.ts';

const RECEIPT = '2026-12345678901-4a6c57eda';
const UNIQUE = `${RECEIPT}|1|1`;

function seedStore() {
  const store = createEmptyStore(2026);
  upsertPayer(store, {
    id: 'p1',
    legalName: 'Bayou Services LLC',
    tin: '72-1234567',
    address: { street: '100 Ryan St', city: 'Lake Charles', state: 'LA', zip: '70601' },
    irisTcc: 'A1B2C',
    phone: '3375550100',
  });
  upsertRecipient(store, {
    id: 'r1',
    legalName: 'Jane Contractor',
    tin: '123-45-6789',
    tinType: 'SSN',
    address: { street: '200 Oak Ave', city: 'Lake Charles', state: 'LA', zip: '70601' },
    w9Status: 'verified',
    accountNumber: 'ACCT-1',
  });
  return store;
}

function seedAllForms() {
  const store = seedStore();
  recordForm(store, { id: 'f-nec', taxYear: 2026, payerId: 'p1', recipientId: 'r1', payload: { formType: '1099-NEC', nonemployeeCompCents: 350_000, federalTaxWithheldCents: 1_000, stateCode: 'LA', stateTaxWithheldCents: 500, stateIncomeCents: 350_000 } });
  recordForm(store, { id: 'f-misc', taxYear: 2026, payerId: 'p1', recipientId: 'r1', payload: { formType: '1099-MISC', rentsCents: 100_000, royaltiesCents: 2_000, otherIncomeCents: 3_000, medicalHealthCents: 4_000, grossAttorneyCents: 5_000, federalTaxWithheldCents: 0, stateCode: 'LA', stateTaxWithheldCents: 100 } });
  recordForm(store, { id: 'f-int', taxYear: 2026, payerId: 'p1', recipientId: 'r1', payload: { formType: '1099-INT', interestIncomeCents: 5_000, earlyWithdrawalPenaltyCents: 100, federalTaxWithheldCents: 0, taxExemptInterestCents: 50, stateCode: 'LA', stateTaxWithheldCents: 10 } });
  recordForm(store, { id: 'f-div', taxYear: 2026, payerId: 'p1', recipientId: 'r1', payload: { formType: '1099-DIV', ordinaryDividendsCents: 5_000, qualifiedDividendsCents: 2_500, totalCapitalGainCents: 100, federalTaxWithheldCents: 0, stateCode: 'LA' } });
  recordForm(store, { id: 'f-r', taxYear: 2026, payerId: 'p1', recipientId: 'r1', payload: { formType: '1099-R', grossDistributionCents: 100_000, taxableAmountCents: 100_000, federalTaxWithheldCents: 10_000, distributionCode: '7', iraSepSimple: true, stateCode: 'LA', stateTaxWithheldCents: 200 } });
  recordForm(store, { id: 'f-k', taxYear: 2026, payerId: 'p1', recipientId: 'r1', payload: { formType: '1099-K', grossAmountCents: 500_000, cardNotPresentCents: 100_000, transactionCount: 10, federalTaxWithheldCents: 0, merchantCategoryCode: '5734', stateCode: 'LA' } });
  recordForm(store, { id: 'f-1098', taxYear: 2026, payerId: 'p1', recipientId: 'r1', payload: { formType: '1098', mortgageInterestCents: 400_000, outstandingPrincipalCents: 10_000_000, mortgageInsuranceCents: 1_000, pointsPaidCents: 2_000, propertyTaxCents: 3_000 } });
  return store;
}

describe('Pub 5718 IRIS A2A XML envelope and form details', () => {
  it('emits official IRS-namespaced IRTransmission structure for every supported form', () => {
    const out = exportIrisXml(seedAllForms(), 2026);
    assert.equal(out.manifest.schemaVersionNum, IRIS_SCHEMA_VERSION);
    assert.ok(out.xml.includes(`xmlns="${IRIS_NS}"`));
    assert.ok(out.xml.includes('<IRTransmissionManifest>'));
    assert.equal(irisSchemaPinForYear(2026).schemaPackage.includes('2026'), true);
    assert.ok(out.xml.includes('<SchemaVersionNum>5.0.7</SchemaVersionNum>'));
    assert.ok(out.xml.includes('<TransmissionTypeCd>O</TransmissionTypeCd>'));
    assert.ok(out.xml.includes('<TestCd>T</TestCd>'));
    assert.ok(out.xml.includes('<TransmitterControlCd>A1B2C</TransmitterControlCd>'));
    assert.ok(out.xml.includes('<IRSubmission1Grp>'));
    assert.ok(out.xml.includes('<IRSubmission1Header>'));
    assert.ok(out.xml.includes('<IRSubmission1Detail>'));
    assert.ok(out.xml.includes('<IssuerDetail>'));
    assert.ok(out.xml.includes('<RecipientDetail>'));
    assert.ok(out.xml.includes('<ParentFormTypeCd>1096</ParentFormTypeCd>'));
    for (const tag of ['Form1099NECDetail', 'Form1099MISCDetail', 'Form1099INTDetail', 'Form1099DIVDetail', 'Form1099RDetail', 'Form1099KDetail', 'Form1098Detail']) {
      assert.ok(out.xml.includes(`<${tag}>`), tag);
    }
    assert.ok(out.xml.includes('<TINSubmittedTypeCd>INDIVIDUAL_TIN</TINSubmittedTypeCd>'));
    assert.ok(out.xml.includes('<PersonName>'));
    assert.ok(out.xml.includes('<USAddress>'));
    assert.ok(out.xml.includes('<NonemployeeCompensationAmt>3500.00</NonemployeeCompensationAmt>'));
    assert.ok(!out.xml.includes('<RecipientTIN>'));
    assert.ok(!out.xml.includes('<RecipientStreet>'));
    assert.ok(!out.xml.includes('<PayerTIN>'));
    assert.ok(!out.xml.includes('<Form1099NEC>'));
    const report = validateIrisXml(out.xml, out.manifest.sha256);
    assert.equal(report.ok, true);
    assert.equal(report.diagnostics.length, 0);
  });

  it('emits CF/SF election state codes, state tax groups, and TotalByStateGrp tie-outs', () => {
    const out = exportIrisXml(seedAllForms(), 2026);
    assert.deepEqual(out.manifest.cfsfStates, ['LA']);
    assert.ok(out.xml.includes('<CFSFElectionInd>1</CFSFElectionInd>'));
    assert.ok(out.xml.includes('<CFSFElectionStateCd>LA</CFSFElectionStateCd>'));
    assert.ok(out.xml.includes('<StateLocalTaxGrp>'));
    assert.ok(out.xml.includes('<Form1099NECTotalByStateGrp>'));
    const necLead = out.xml.slice(out.xml.indexOf('<Form1099NECDetail>'), out.xml.indexOf('</Form1099NECDetail>'));
    assert.ok(necLead.indexOf('<CFSFElectionStateCd>LA</CFSFElectionStateCd>') < necLead.indexOf('<VoidInd>'));
  });

  it('ties Form 1096 control totals to the IRIS package and masks payer TINs', () => {
    const out = exportIrisXml(seedAllForms(), 2026);
    assert.equal(out.form1096.formCount, 7);
    assert.equal(out.form1096.federalIncomeTaxWithheldCents, 11_000);
    assert.equal(out.form1096.sha256, out.manifest.sha256);
    assert.equal(out.form1096.byteSize, out.manifest.byteSize);
    assert.equal(out.form1096.totalsByFormType.length, 7);
    assert.equal(out.form1096.payers[0]?.maskedTin, '**-***4567');
    assert.ok(!JSON.stringify(out.form1096).includes('721234567'));
    assert.equal(out.manifest.formCount, 7);
    assert.equal(out.manifest.payerCount, 1);
  });

  it('is byte-for-byte deterministic across repeated original exports (FM-018)', () => {
    const store = seedAllForms();
    const a = exportIrisXml(store, 2026);
    const b = exportIrisXml(store, 2026);
    assert.equal(a.xml, b.xml);
    assert.equal(a.manifest.sha256, b.manifest.sha256);
    assert.equal(a.manifest.uniqueTransmissionId, b.manifest.uniqueTransmissionId);
  });

  it('S5-14 root IRTransmission uses namespace urn:us:gov:treasury:irs:ir', () => {
    const out = exportIrisXml(seedAllForms(), 2026);
    assert.ok(out.xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
    assert.ok(out.xml.includes('<IRTransmission xmlns="urn:us:gov:treasury:irs:ir">'));
    assert.equal(IRIS_NS, 'urn:us:gov:treasury:irs:ir');
  });

  it('S5-15 manifest carries year-pinned SchemaVersionNum, UTID, tax year, type, test, transmitter, and counts', () => {
    const ty2026 = exportIrisXml(seedAllForms(), 2026);
    assert.equal(ty2026.manifest.schemaVersionNum, irisSchemaPinForYear(2026).schemaVersionNum);
    assert.ok(ty2026.manifest.schemaPackage.includes('v1.2'));
    assert.ok(ty2026.xml.includes('<IRTransmissionManifest>'));
    assert.ok(ty2026.xml.includes('<SchemaVersionNum>5.0.7</SchemaVersionNum>'));
    assert.ok(ty2026.xml.includes(`<UniqueTransmissionId>${ty2026.manifest.uniqueTransmissionId}</UniqueTransmissionId>`));
    assert.ok(ty2026.xml.includes('<TaxYr>2026</TaxYr>'));
    assert.ok(ty2026.xml.includes('<TransmissionTypeCd>O</TransmissionTypeCd>'));
    assert.ok(ty2026.xml.includes('<TestCd>T</TestCd>'));
    assert.ok(ty2026.xml.includes('<TransmitterGrp>'));
    assert.ok(ty2026.xml.includes('<TotalIssuerFormCnt>'));
    assert.ok(ty2026.xml.includes('<TotalRecipientFormCnt>'));
    const store2025 = createEmptyStore(2025);
    upsertPayer(store2025, { id: 'p1', legalName: 'Bayou Services LLC', tin: '72-1234567', address: { street: '100 Ryan St', city: 'Lake Charles', state: 'LA', zip: '70601' }, irisTcc: 'A1B2C', phone: '3375550100' });
    upsertRecipient(store2025, { id: 'r1', legalName: 'Jane Contractor', tin: '123-45-6789', tinType: 'SSN', address: { street: '200 Oak Ave', city: 'Lake Charles', state: 'LA', zip: '70601' }, w9Status: 'verified' });
    recordForm(store2025, { id: 'f-nec', taxYear: 2025, payerId: 'p1', recipientId: 'r1', payload: { formType: '1099-NEC', nonemployeeCompCents: 80_000, federalTaxWithheldCents: 0 } });
    const ty2025 = exportIrisXml(store2025, 2025);
    assert.equal(ty2025.manifest.schemaVersionNum, '5.0.7');
    assert.ok(ty2025.manifest.schemaPackage.includes('v3.1'));
    assert.ok(ty2025.xml.includes('<SchemaVersionNum>5.0.7</SchemaVersionNum>'));
    const stale = validateIrisXml(ty2026.xml.replace('<SchemaVersionNum>5.0.7</SchemaVersionNum>', '<SchemaVersionNum>2.0.3</SchemaVersionNum>'));
    assert.equal(stale.diagnostics.some((d) => d.code === 'IRIS_SCHEMA_VERSION'), true);
  });

  it('S5-16 each payer submission is IRSubmission1Grp with header and detail', () => {
    const out = exportIrisXml(seedAllForms(), 2026);
    assert.ok(out.xml.includes('<IRSubmission1Grp>'));
    assert.ok(out.xml.includes('<IRSubmission1Header>'));
    assert.ok(out.xml.includes('<IRSubmission1Detail>'));
  });

  it('S5-17 payer is IssuerDetail with TIN, TINSubmittedTypeCd, name, and MailingAddressGrp', () => {
    const out = exportIrisXml(seedAllForms(), 2026);
    const issuer = out.xml.slice(out.xml.indexOf('<IssuerDetail>'), out.xml.indexOf('</IssuerDetail>'));
    assert.ok(issuer.includes('<TIN>721234567</TIN>'));
    assert.ok(issuer.includes('<TINSubmittedTypeCd>BUSINESS_TIN</TINSubmittedTypeCd>'));
    assert.ok(issuer.includes('<BusinessName>') || issuer.includes('<PersonName>'));
    assert.ok(issuer.includes('<MailingAddressGrp>'));
  });

  it('S5-18 1099-NEC and 1099-MISC records use official Detail element names', () => {
    const out = exportIrisXml(seedAllForms(), 2026);
    assert.ok(out.xml.includes('<Form1099NECDetail>'));
    assert.ok(out.xml.includes('<Form1099MISCDetail>'));
    assert.ok(!out.xml.includes('<Form1099NEC>'));
    assert.ok(!out.xml.includes('<Form1099MISC>'));
  });

  it('S5-19 recipient is RecipientDetail with TIN, TINSubmittedTypeCd, name, and address groups', () => {
    const out = exportIrisXml(seedAllForms(), 2026);
    const recipient = out.xml.slice(out.xml.indexOf('<RecipientDetail>'), out.xml.indexOf('</RecipientDetail>'));
    assert.ok(recipient.includes('<TIN>123456789</TIN>'));
    assert.ok(recipient.includes('<TINSubmittedTypeCd>INDIVIDUAL_TIN</TINSubmittedTypeCd>'));
    assert.ok(recipient.includes('<PersonName>'));
    assert.ok(recipient.includes('<USAddress>'));
  });

  it('S5-20 NEC compensation uses NonemployeeCompensationAmt', () => {
    const out = exportIrisXml(seedAllForms(), 2026);
    assert.ok(out.xml.includes('<NonemployeeCompensationAmt>3500.00</NonemployeeCompensationAmt>'));
    assert.ok(!out.xml.includes('<NonemployeeCompAmt>'));
  });

  it('S5-21 TY2026 XML validates with xmllint against the local structural XSD', () => {
    const ty2026 = exportIrisXml(seedAllForms(), 2026);
    const dir = mkdtempSync(join(tmpdir(), 'iris-xsd-'));
    const xmlPath = join(dir, 'ty2026.xml');
    writeFileSync(xmlPath, ty2026.xml);
    const wellFormed = spawnSync('xmllint', ['--noout', xmlPath], { encoding: 'utf8' });
    assert.equal(wellFormed.error, undefined, wellFormed.error?.message ?? 'xmllint is required for S5-21');
    assert.equal(wellFormed.status, 0, wellFormed.stderr);
    const xsd = fileURLToPath(new URL('./fixtures/iris-pub5718-local.xsd', import.meta.url));
    const schema = spawnSync('xmllint', ['--noout', '--schema', xsd, xmlPath], { encoding: 'utf8' });
    assert.equal(schema.error, undefined, schema.error?.message ?? 'xmllint is required for S5-21');
    assert.equal(schema.status, 0, schema.stderr);
    assert.equal(validateIrisXml(ty2026.xml, ty2026.manifest.sha256).ok, true);
  });
});

describe('Original, Type 1, Type 2, Void, and Replacement transmissions', () => {
  it('files a Type 1 correction with CorrectedInd, UniqueRecordId, and OriginalReceiptId', () => {
    const store = seedStore();
    recordForm(store, { id: 'f-nec', taxYear: 2026, payerId: 'p1', recipientId: 'r1', payload: { formType: '1099-NEC', nonemployeeCompCents: 350_000, federalTaxWithheldCents: 0 } });
    correctForm(store, 'f-nec', 'f-nec-c', { formType: '1099-NEC', nonemployeeCompCents: 360_000, federalTaxWithheldCents: 0 });
    const out = exportIrisXml(store, 2026, {
      transmissionTypeCd: 'C',
      originalReceiptId: RECEIPT,
      uniqueRecordIds: new Map([['f-nec-c', UNIQUE]]),
    });
    assert.ok(out.xml.includes('<TransmissionTypeCd>C</TransmissionTypeCd>'));
    assert.ok(out.xml.includes('<CorrectedInd>1</CorrectedInd>'));
    assert.ok(out.xml.includes(`<UniqueRecordId>${UNIQUE}</UniqueRecordId>`));
    assert.ok(out.xml.includes(`<OriginalReceiptId>${RECEIPT}</OriginalReceiptId>`));
    assert.ok(out.xml.includes('<NonemployeeCompensationAmt>3600.00</NonemployeeCompensationAmt>'));
    assert.equal(validateIrisXml(out.xml).ok, true);
  });

  it('files a Type 2 zero-amount correction and a later original reissue', () => {
    const store = seedStore();
    recordForm(store, { id: 'f-nec', taxYear: 2026, payerId: 'p1', recipientId: 'r1', payload: { formType: '1099-NEC', nonemployeeCompCents: 350_000, federalTaxWithheldCents: 0 } });
    correctForm(store, 'f-nec', 'f-nec-c', { formType: '1099-NEC', nonemployeeCompCents: 360_000, federalTaxWithheldCents: 0 });
    const step1 = exportIrisXml(store, 2026, {
      transmissionTypeCd: 'C',
      correctionKind: 'type2',
      originalReceiptId: RECEIPT,
      uniqueRecordIds: new Map([['f-nec', UNIQUE]]),
    });
    assert.ok(step1.xml.includes('<CorrectedInd>1</CorrectedInd>'));
    assert.ok(!step1.xml.includes('<NonemployeeCompensationAmt>3600.00</NonemployeeCompensationAmt>'));
    const step2 = exportIrisXml(store, 2026, { reissueCorrectedAsOriginal: true });
    assert.ok(step2.xml.includes('<TransmissionTypeCd>O</TransmissionTypeCd>'));
    assert.ok(step2.xml.includes('<CorrectedInd>0</CorrectedInd>'));
    assert.ok(step2.xml.includes('<NonemployeeCompensationAmt>3600.00</NonemployeeCompensationAmt>'));
  });

  it('files a void as a zero-amount correction with VoidInd fixed to 0', () => {
    const store = seedStore();
    recordForm(store, { id: 'f-nec', taxYear: 2026, payerId: 'p1', recipientId: 'r1', payload: { formType: '1099-NEC', nonemployeeCompCents: 350_000, federalTaxWithheldCents: 0 } });
    voidForm(store, 'f-nec', 'filed in error');
    const out = exportIrisXml(store, 2026, {
      transmissionTypeCd: 'C',
      originalReceiptId: RECEIPT,
      uniqueRecordIds: new Map([['f-nec', UNIQUE]]),
    });
    assert.ok(out.xml.includes('<VoidInd>0</VoidInd>'));
    assert.ok(out.xml.includes('<CorrectedInd>1</CorrectedInd>'));
    assert.ok(!out.xml.includes('<NonemployeeCompensationAmt>3500.00</NonemployeeCompensationAmt>'));
  });

  it('files a replacement transmission with OriginalReceiptId', () => {
    const store = seedAllForms();
    const out = exportIrisXml(store, 2026, { transmissionTypeCd: 'R', originalReceiptId: RECEIPT });
    assert.ok(out.xml.includes('<TransmissionTypeCd>R</TransmissionTypeCd>'));
    assert.ok(out.xml.includes(`<OriginalReceiptId>${RECEIPT}</OriginalReceiptId>`));
    assert.equal(validateIrisXml(out.xml).ok, true);
  });

  it('fails closed when correction or replacement reference IDs are missing', () => {
    const store = seedStore();
    recordForm(store, { id: 'f-nec', taxYear: 2026, payerId: 'p1', recipientId: 'r1', payload: { formType: '1099-NEC', nonemployeeCompCents: 350_000, federalTaxWithheldCents: 0 } });
    correctForm(store, 'f-nec', 'f-nec-c', { formType: '1099-NEC', nonemployeeCompCents: 360_000, federalTaxWithheldCents: 0 });
    assert.throws(() => exportIrisXml(store, 2026, { transmissionTypeCd: 'C' }), EformsError);
    assert.throws(() => exportIrisXml(store, 2026, { transmissionTypeCd: 'C', originalReceiptId: RECEIPT }), EformsError);
    assert.throws(() => exportIrisXml(store, 2026, { transmissionTypeCd: 'R' }), EformsError);
  });
});
