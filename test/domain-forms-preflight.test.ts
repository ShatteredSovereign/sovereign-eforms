import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import {
  assertPreflightPassed,
  buildW3Summary,
  correctForm,
  createEmptyStore,
  EformsError,
  formatTin,
  getCfsfStateNumericCode,
  getTaxYearRules,
  initStore,
  loadStore,
  maskTin,
  recordForm,
  requiresBackupWithholding,
  resolveNecThresholdCents,
  runPreflight,
  sanitizeLogText,
  saveStore,
  upsertPayer,
  upsertRecipient,
  validateTin,
  verifyAuditChain,
  voidForm,
} from '../src/index.ts';

function seedStore(year: 2025 | 2026 = 2026) {
  const store = createEmptyStore(year);
  upsertPayer(store, {
    id: 'p1',
    legalName: 'Infinite Systems LLC',
    tin: '81-2345678',
    address: { street: '100 Main St', city: 'Lake Charles', state: 'LA', zip: '70601' },
    irisTcc: 'A1B2C',
    stateEmployerId: 'LA-1001',
    phone: '337-555-0100',
  });
  upsertRecipient(store, {
    id: 'r1',
    legalName: 'Jane Contractor',
    tin: '123-45-6789',
    tinType: 'SSN',
    address: { street: '200 Oak St', city: 'Lake Charles', state: 'LA', zip: '70601' },
    w9Status: 'verified',
    accountNumber: 'ACCT-1',
  });
  return store;
}

describe('TIN governance, W-9, forms lifecycle & fail-closed preflight', () => {
  it('validates EIN/SSN/ITIN, masks values, and scrubs raw TINs from log text', () => {
    assert.equal(validateTin('81-2345678', 'EIN').valid, true);
    assert.equal(validateTin('00-1234567', 'EIN').valid, false);
    assert.equal(validateTin('123-45-6789', 'SSN').valid, true);
    assert.equal(validateTin('666-45-6789', 'SSN').valid, false);
    assert.equal(validateTin('123-00-6789', 'SSN').valid, false);
    assert.equal(validateTin('912-70-1234', 'ITIN').valid, true);
    assert.equal(validateTin('812-70-1234', 'ITIN').valid, false);
    assert.equal(validateTin('912-10-1234', 'ITIN').valid, false);
    assert.equal(validateTin('912-70-0000', 'ITIN').valid, false);
    assert.equal(validateTin('1234', 'SSN').valid, false);

    assert.equal(maskTin('123-45-6789', 'SSN'), '***-**-6789');
    assert.equal(maskTin('81-2345678', 'EIN'), '**-***5678');
    assert.equal(maskTin('bad', 'EIN'), '**-*******');
    assert.equal(maskTin('bad', 'SSN'), '***-**-****');
    assert.equal(formatTin('812345678', 'EIN'), '81-2345678');
    assert.throws(() => formatTin('123', 'SSN'), EformsError);

    assert.equal(requiresBackupWithholding('verified', true), false);
    assert.equal(requiresBackupWithholding('pending', true), true);
    assert.equal(requiresBackupWithholding('missing', false), true);

    const scrubbed = sanitizeLogText('Checked SSN 123-45-6789 and EIN 81-2345678');
    assert.ok(!scrubbed.includes('123-45-6789'));
    assert.ok(!scrubbed.includes('81-2345678'));
    assert.ok(scrubbed.includes('***-**-6789'));
    assert.ok(scrubbed.includes('**-***5678'));
  });

  it('supports Tax Year 2025 & 2026 rules, all 8 form types, corrections, voids, and W-3 totals', () => {
    assert.equal(getTaxYearRules(2025).necDefaultThresholdCents, 60_000);
    assert.equal(getTaxYearRules(2026).necDefaultThresholdCents, 200_000);
    assert.equal(resolveNecThresholdCents(2026, 60_000), 60_000);
    assert.equal(getCfsfStateNumericCode('LA'), '22');
    assert.equal(getCfsfStateNumericCode(undefined), undefined);

    const store = seedStore(2026);
    recordForm(store, { id: 'f-nec', taxYear: 2026, payerId: 'p1', recipientId: 'r1', payload: { formType: '1099-NEC', nonemployeeCompCents: 350_000, federalTaxWithheldCents: 0, stateCode: 'LA', stateTaxWithheldCents: 0, stateIncomeCents: 350_000 } });
    recordForm(store, { id: 'f-misc', taxYear: 2026, payerId: 'p1', recipientId: 'r1', payload: { formType: '1099-MISC', rentsCents: 120_000, royaltiesCents: 5_000, otherIncomeCents: 0, medicalHealthCents: 0, grossAttorneyCents: 0, federalTaxWithheldCents: 0, stateCode: 'LA' } });
    recordForm(store, { id: 'f-int', taxYear: 2026, payerId: 'p1', recipientId: 'r1', payload: { formType: '1099-INT', interestIncomeCents: 25_000, earlyWithdrawalPenaltyCents: 0, federalTaxWithheldCents: 0, taxExemptInterestCents: 0 } });
    recordForm(store, { id: 'f-div', taxYear: 2026, payerId: 'p1', recipientId: 'r1', payload: { formType: '1099-DIV', ordinaryDividendsCents: 50_000, qualifiedDividendsCents: 30_000, totalCapitalGainCents: 10_000, federalTaxWithheldCents: 0 } });
    recordForm(store, { id: 'f-r', taxYear: 2026, payerId: 'p1', recipientId: 'r1', payload: { formType: '1099-R', grossDistributionCents: 500_000, taxableAmountCents: 500_000, federalTaxWithheldCents: 50_000, distributionCode: '7', iraSepSimple: true } });
    recordForm(store, { id: 'f-k', taxYear: 2026, payerId: 'p1', recipientId: 'r1', payload: { formType: '1099-K', grossAmountCents: 1_000_000, cardNotPresentCents: 400_000, transactionCount: 25, federalTaxWithheldCents: 0 } });
    recordForm(store, { id: 'f-1098', taxYear: 2026, payerId: 'p1', recipientId: 'r1', payload: { formType: '1098', mortgageInterestCents: 800_000, outstandingPrincipalCents: 20_000_000, mortgageInsuranceCents: 0, pointsPaidCents: 0, propertyTaxCents: 200_000 } });
    recordForm(store, {
      id: 'f-w2',
      taxYear: 2026,
      payerId: 'p1',
      recipientId: 'r1',
      payload: {
        formType: 'W-2',
        wagesTipsOtherCents: 10_000_000,
        federalIncomeTaxWithheldCents: 1_500_000,
        socialSecurityWagesCents: 10_000_000,
        socialSecurityTaxWithheldCents: 620_000,
        medicareWagesCents: 10_000_000,
        medicareTaxWithheldCents: 145_000,
        socialSecurityTipsCents: 0,
        allocatedTipsCents: 0,
        dependentCareBenefitsCents: 0,
        nonqualifiedPlansCents: 0,
        box12: [{ code: 'D', amountCents: 500_000 }],
        statutoryEmployee: false,
        retirementPlan: true,
        thirdPartySickPay: false,
        stateCode: 'LA',
        stateWagesCents: 10_000_000,
        stateIncomeTaxCents: 300_000,
      },
    });

    const corr = correctForm(store, 'f-nec', 'f-nec-corr', { formType: '1099-NEC', nonemployeeCompCents: 375_000, federalTaxWithheldCents: 0, stateCode: 'LA' });
    assert.equal(corr.isCorrection, true);
    assert.equal(corr.supersedesFormId, 'f-nec');

    const voided = voidForm(store, 'f-nec', 'Superseded by corrected filing');
    assert.equal(voided.status, 'void');

    const w3 = buildW3Summary(store, 'p1', 2026);
    assert.equal(w3.w2Count, 1);
    assert.equal(w3.wagesTipsOtherCents, 10_000_000);
    assert.equal(verifyAuditChain(store), true);

    assert.throws(() => recordForm(store, { id: 'f-div-bad', taxYear: 2026, payerId: 'p1', recipientId: 'r1', payload: { formType: '1099-DIV', ordinaryDividendsCents: 100, qualifiedDividendsCents: 200, totalCapitalGainCents: 0, federalTaxWithheldCents: 0 } }), EformsError);
    assert.throws(() => recordForm(store, { id: 'f-r-bad', taxYear: 2026, payerId: 'p1', recipientId: 'r1', payload: { formType: '1099-R', grossDistributionCents: 100, taxableAmountCents: 100, federalTaxWithheldCents: 0, distributionCode: 'ZZ', iraSepSimple: false } }), EformsError);
    assert.throws(() => recordForm(store, { id: 'f-w2-bad', taxYear: 2026, payerId: 'p1', recipientId: 'r1', payload: { formType: 'W-2', wagesTipsOtherCents: 100, federalIncomeTaxWithheldCents: 0, socialSecurityWagesCents: 100, socialSecurityTaxWithheldCents: 0, medicareWagesCents: 100, medicareTaxWithheldCents: 0, socialSecurityTipsCents: 0, allocatedTipsCents: 0, dependentCareBenefitsCents: 0, nonqualifiedPlansCents: 0, box12: [{ code: 'NOPE', amountCents: 10 }], statutoryEmployee: false, retirementPlan: false, thirdPartySickPay: false } }), EformsError);
    assert.throws(() => correctForm(store, 'missing', 'c1', { formType: '1099-NEC', nonemployeeCompCents: 100, federalTaxWithheldCents: 0 }), EformsError);
    assert.throws(() => correctForm(store, 'f-misc', 'c2', { formType: '1099-NEC', nonemployeeCompCents: 100, federalTaxWithheldCents: 0 }), EformsError);
    assert.throws(() => voidForm(store, 'missing', 'none'), EformsError);
  });

  it('fails closed in preflight on invalid TIN/EIN/TCC and surfaces W-9 / SS / Medicare / threshold warnings', () => {
    const store = createEmptyStore(2026);
    assert.equal(runPreflight(store, 2026, 'all').ok, false);

    store.payers.push({ id: 'p-bad', legalName: 'Bad Payer', tin: '000000000', tinType: 'EIN', address: { street: '1 St', city: 'LC', state: 'LA', zip: '70601' }, cfsfEnabled: true });
    store.recipients.push({ id: 'r-bad', legalName: 'Missing W9', tin: '666000000', tinType: 'SSN', address: { street: '2 St', city: 'LC', state: 'LA', zip: '70601' }, w9Status: 'missing', backupWithholdingRequired: true });
    recordForm(store, { id: 'n1', taxYear: 2026, payerId: 'p-bad', recipientId: 'r-bad', payload: { formType: '1099-NEC', nonemployeeCompCents: 50_000, federalTaxWithheldCents: 0 } });

    const rep = runPreflight(store, 2026, 'iris');
    assert.equal(rep.ok, false);
    assert.ok(rep.blockers.some((b) => b.code === 'PAYER_EIN_INVALID'));
    assert.ok(rep.blockers.some((b) => b.code === 'PAYER_TCC_INVALID'));
    assert.ok(rep.blockers.some((b) => b.code === 'RECIPIENT_TIN_INVALID'));
    assert.ok(rep.warnings.some((w) => w.code === 'BACKUP_WITHHOLDING_24PCT'));
    assert.ok(rep.warnings.some((w) => w.code === 'BELOW_NEC_THRESHOLD'));
    assert.throws(() => assertPreflightPassed(rep), EformsError);

    const w2Store = seedStore(2026);
    recordForm(w2Store, {
      id: 'w2-high',
      taxYear: 2026,
      payerId: 'p1',
      recipientId: 'r1',
      payload: {
        formType: 'W-2',
        wagesTipsOtherCents: 25_000_000,
        federalIncomeTaxWithheldCents: 4_000_000,
        socialSecurityWagesCents: 25_000_000,
        socialSecurityTaxWithheldCents: 1_143_900,
        medicareWagesCents: 25_000_000,
        medicareTaxWithheldCents: 300_000,
        socialSecurityTipsCents: 0,
        allocatedTipsCents: 0,
        dependentCareBenefitsCents: 0,
        nonqualifiedPlansCents: 0,
        box12: [],
        statutoryEmployee: false,
        retirementPlan: false,
        thirdPartySickPay: false,
      },
    });
    const w2Rep = runPreflight(w2Store, 2026, 'efw2');
    assert.equal(w2Rep.ok, true);
    assert.ok(w2Rep.warnings.some((w) => w.code === 'W2_SS_WAGE_BASE_EXCEEDED'));
    assert.ok(w2Rep.warnings.some((w) => w.code === 'W2_MEDICARE_MISMATCH'));
  });

  it('persists store atomically, detects corrupt schema, and catches audit tampering', () => {
    const dir = mkdtempSync(join(tmpdir(), 'sef-store-'));
    try {
      const s = initStore(dir, 2026);
      assert.equal(initStore(dir, 2026).settings.taxYear, 2026);
      upsertPayer(s, { id: 'p1', legalName: 'Test Co', tin: '81-2345678', address: { street: '1 St', city: 'LC', state: 'LA', zip: '70601' }, irisTcc: 'A1B2C' });
      saveStore(dir, s);
      const loaded = loadStore(dir);
      assert.equal(loaded.payers.length, 1);
      assert.equal(verifyAuditChain(loaded), true);

      const tampered = structuredClone(loaded);
      (tampered.auditLog[0] as { summary: string }).summary = 'tampered';
      assert.equal(verifyAuditChain(tampered), false);

      writeFileSync(join(dir, 'store.json'), JSON.stringify({ schemaVersion: 99 }));
      assert.throws(() => loadStore(dir), EformsError);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
