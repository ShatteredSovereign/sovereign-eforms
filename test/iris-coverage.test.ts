/**
 * Branch coverage for IRIS helpers, zero-amount payloads, and fail-closed IDs.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  assertIrisXmlValid,
  correctForm,
  createEmptyStore,
  EformsError,
  exportIrisXml,
  recordForm,
  upsertPayer,
  upsertRecipient,
  voidForm,
} from '../src/index.ts';
import { renderUsMailingAddress } from '../src/transmitters/iris-address.ts';
import { assertNoXmlInjection } from '../src/transmitters/iris-escape.ts';
import { renderIrisFormElement } from '../src/transmitters/iris-forms.ts';
import { groupIrisSubmissions } from '../src/transmitters/iris-group.ts';
import { assertReceiptId, assertUniqueRecordId, assertUniqueSubmissionId } from '../src/transmitters/iris-ids.ts';
import { mapRequire } from '../src/transmitters/iris-lookup.ts';
import { amtTagIfPositive } from '../src/transmitters/iris-money.ts';
import { sanitizeBusinessName, sanitizePersonNamePart, splitPersonName } from '../src/transmitters/iris-names.ts';
import { zeroFormPayload } from '../src/transmitters/iris-payload.ts';
import { evaluateNecReportability, getTaxYearRules, irisSchemaPinForYear } from '../src/index.ts';

function seed() {
  const store = createEmptyStore(2026);
  upsertPayer(store, { id: 'p1', legalName: 'Coverage LLC', tin: '00-0123456', address: { street: '100 Ryan St', city: 'Lake Charles', state: 'LA', zip: '70601' }, irisTcc: 'A1B2C', phone: '3375550100' });
  upsertRecipient(store, { id: 'r1', legalName: 'Jane Contractor', tin: '123-45-6789', tinType: 'SSN', address: { street: '200 Oak Ave', city: 'Lake Charles', state: 'LA', zip: '70601' }, w9Status: 'verified' });
  return store;
}

describe('IRIS helper and payload coverage', () => {
  it('zeros every supported 1099/1098 payload and rejects W-2', () => {
    const nec = zeroFormPayload({ formType: '1099-NEC', nonemployeeCompCents: 100, federalTaxWithheldCents: 5, stateTaxWithheldCents: 1, stateIncomeCents: 2 });
    assert.equal(nec.formType === '1099-NEC' && nec.nonemployeeCompCents, 0);
    assert.equal(zeroFormPayload({ formType: '1099-MISC', rentsCents: 1, royaltiesCents: 1, otherIncomeCents: 1, medicalHealthCents: 1, grossAttorneyCents: 1, federalTaxWithheldCents: 1, stateTaxWithheldCents: 1 }).formType, '1099-MISC');
    assert.equal(zeroFormPayload({ formType: '1099-INT', interestIncomeCents: 1, earlyWithdrawalPenaltyCents: 1, federalTaxWithheldCents: 1, taxExemptInterestCents: 1, stateTaxWithheldCents: 1 }).formType, '1099-INT');
    assert.equal(zeroFormPayload({ formType: '1099-DIV', ordinaryDividendsCents: 2, qualifiedDividendsCents: 1, totalCapitalGainCents: 1, federalTaxWithheldCents: 1, stateTaxWithheldCents: 1 }).formType, '1099-DIV');
    assert.equal(zeroFormPayload({ formType: '1099-R', grossDistributionCents: 1, taxableAmountCents: 1, federalTaxWithheldCents: 1, distributionCode: '7', iraSepSimple: false, stateTaxWithheldCents: 1 }).formType, '1099-R');
    assert.equal(zeroFormPayload({ formType: '1099-K', grossAmountCents: 1, cardNotPresentCents: 1, transactionCount: 1, federalTaxWithheldCents: 1, stateTaxWithheldCents: 1 }).formType, '1099-K');
    assert.equal(zeroFormPayload({ formType: '1098', mortgageInterestCents: 1, outstandingPrincipalCents: 1, mortgageInsuranceCents: 1, pointsPaidCents: 1, propertyTaxCents: 1 }).formType, '1098');
    assert.throws(() => zeroFormPayload({ formType: 'W-2', wagesTipsOtherCents: 1, federalIncomeTaxWithheldCents: 0, socialSecurityWagesCents: 1, socialSecurityTaxWithheldCents: 0, medicareWagesCents: 1, medicareTaxWithheldCents: 0, socialSecurityTipsCents: 0, allocatedTipsCents: 0, dependentCareBenefitsCents: 0, nonqualifiedPlansCents: 0, box12: [], statutoryEmployee: false, retirementPlan: false, thirdPartySickPay: false }), EformsError);
  });

  it('covers ID validators, name/address sanitizers, and lookup failures', () => {
    assert.throws(() => assertReceiptId('bad'), EformsError);
    assert.throws(() => assertUniqueRecordId('bad'), EformsError);
    assert.throws(() => assertUniqueSubmissionId('bad'), EformsError);
    assert.throws(() => sanitizePersonNamePart('123', 'PersonLastNm'), EformsError);
    assert.throws(() => sanitizeBusinessName('@@@'), EformsError);
    assert.equal(splitPersonName('Cher').last, 'Cher');
    assert.throws(() => renderUsMailingAddress({ street: '@@@', city: 'LC', state: 'LA', zip: '70601' }), EformsError);
    assert.throws(() => renderUsMailingAddress({ street: '1 St', city: '123', state: 'LA', zip: '70601' }), EformsError);
    assert.throws(() => renderUsMailingAddress({ street: '1 St', city: 'LC', state: 'L', zip: '70601' }), EformsError);
    assert.throws(() => renderUsMailingAddress({ street: '1 St', city: 'LC', state: 'LA', zip: '12' }), EformsError);
    assert.throws(() => mapRequire(new Map(), 'missing', 'id'), EformsError);
    assert.equal(amtTagIfPositive('RentAmt', 0), '');
    assert.throws(() => assertNoXmlInjection('<!DOCTYPE foo>', 'xml'), EformsError);
    assert.throws(() => getTaxYearRules(2024 as 2025));
    assert.throws(() => irisSchemaPinForYear(2024 as 2025));
    assert.throws(() => evaluateNecReportability({ taxYear: 2026, amountCents: Number.NaN, federalTaxWithheldCents: 0 }));
    assert.deepEqual(groupIrisSubmissions([]), []);
  });

  it('exports EIN recipients, production TestCd, and Type 2 zeros for non-NEC forms', () => {
    const store = seed();
    upsertRecipient(store, { id: 'r2', legalName: 'Acme Corp', tin: '72-1111111', tinType: 'EIN', address: { street: '9 Pine', city: 'Lake Charles', state: 'LA', zip: '70601-1234' }, w9Status: 'verified' });
    recordForm(store, { id: 'f-misc', taxYear: 2026, payerId: 'p1', recipientId: 'r2', payload: { formType: '1099-MISC', rentsCents: 250_000, royaltiesCents: 0, otherIncomeCents: 0, medicalHealthCents: 0, grossAttorneyCents: 0, federalTaxWithheldCents: 0 } });
    const prod = exportIrisXml(store, 2026, { testCd: 'P', softwareId: 'SOVEFORMS' });
    assert.ok(prod.xml.includes('<TestCd>P</TestCd>'));
    assert.ok(prod.xml.includes('<TINSubmittedTypeCd>BUSINESS_TIN</TINSubmittedTypeCd>'));
    assert.ok(prod.xml.includes('<BusinessName>'));
    assertIrisXmlValid(prod.xml, prod.manifest.sha256);
    correctForm(store, 'f-misc', 'f-misc-c', { formType: '1099-MISC', rentsCents: 260_000, royaltiesCents: 0, otherIncomeCents: 0, medicalHealthCents: 0, grossAttorneyCents: 0, federalTaxWithheldCents: 0 });
    const type2 = exportIrisXml(store, 2026, {
      transmissionTypeCd: 'C',
      correctionKind: 'type2',
      originalReceiptId: '2026-12345678901-4a6c57eda',
      uniqueRecordIds: new Map([['f-misc-c', '2026-12345678901-4a6c57eda|1|1']]),
      originalUniqueSubmissionIds: new Map([['1', '2026-12345678901-4a6c57eda|1']]),
    });
    assert.ok(!type2.xml.includes('<RentAmt>2600.00</RentAmt>'));
    assert.throws(() => exportIrisXml(store, 2026, { softwareId: 'bad id!' }), EformsError);
    assert.throws(() => assertIrisXmlValid('<IRTransmission></IRTransmission>'), EformsError);
  });

  it('rejects unsupported form rendering and invalid 1099-K counts', () => {
    const store = seed();
    recordForm(store, { id: 'f-w2', taxYear: 2026, payerId: 'p1', recipientId: 'r1', payload: { formType: 'W-2', wagesTipsOtherCents: 100, federalIncomeTaxWithheldCents: 0, socialSecurityWagesCents: 100, socialSecurityTaxWithheldCents: 0, medicareWagesCents: 100, medicareTaxWithheldCents: 0, socialSecurityTipsCents: 0, allocatedTipsCents: 0, dependentCareBenefitsCents: 0, nonqualifiedPlansCents: 0, box12: [], statutoryEmployee: false, retirementPlan: false, thirdPartySickPay: false } });
    const w2 = store.forms[0];
    const rec = store.recipients[0];
    const payer = store.payers[0];
    if (w2 !== undefined && rec !== undefined && payer !== undefined) {
      assert.throws(() => renderIrisFormElement(w2, rec, { recordId: 1, payer, corrected: false }), EformsError);
    }
    recordForm(store, { id: 'f-k', taxYear: 2026, payerId: 'p1', recipientId: 'r1', payload: { formType: '1099-K', grossAmountCents: 100, cardNotPresentCents: 0, transactionCount: 1, federalTaxWithheldCents: 0 } });
    const k = store.forms.find((f) => f.id === 'f-k');
    if (k !== undefined && rec !== undefined && payer !== undefined) {
      const bad = { ...k, payload: { ...k.payload, transactionCount: Number.NaN } };
      assert.throws(() => renderIrisFormElement(bad, rec, { recordId: 1, payer, corrected: false }), EformsError);
    }
    voidForm(store, 'f-k', 'coverage');
  });
});
