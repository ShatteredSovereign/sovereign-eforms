/**
 * Spec C Suite 5: 1099-NEC / 1099-MISC threshold boundaries and C/S-corp exceptions.
 * CPA REVIEW ITEM: statutory thresholds and corporate exemption rules.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  createEmptyStore,
  evaluateMiscReportability,
  evaluateNecReportability,
  getTaxYearRules,
  recordForm,
  runPreflight,
  upsertPayer,
  upsertRecipient,
} from '../src/index.ts';

const NEC = (year: 2025 | 2026, amountCents: number, withheld = 0, extra: { entityType?: 'c-corp' | 's-corp' | 'llc-partnership'; paymentCategory?: 'general' | 'attorneys_fees' } = {}) =>
  evaluateNecReportability({ taxYear: year, amountCents, federalTaxWithheldCents: withheld, ...extra });

function miscPayload(overrides: Partial<{ rentsCents: number; royaltiesCents: number; otherIncomeCents: number; medicalHealthCents: number; grossAttorneyCents: number; federalTaxWithheldCents: number }>) {
  return {
    formType: '1099-MISC' as const,
    rentsCents: 0,
    royaltiesCents: 0,
    otherIncomeCents: 0,
    medicalHealthCents: 0,
    grossAttorneyCents: 0,
    federalTaxWithheldCents: 0,
    ...overrides,
  };
}

describe('Suite 5.1 threshold boundaries', () => {
  it('S5-01 through S5-04 apply TY2025 $600 and TY2026 $2,000 NEC/MISC floors', () => {
    assert.equal(getTaxYearRules(2025).necDefaultThresholdCents, 60_000);
    assert.equal(getTaxYearRules(2026).necDefaultThresholdCents, 200_000);
    assert.equal(getTaxYearRules(2026).miscAttorneyGrossProceedsThresholdCents, 60_000);
    for (const year of [2025, 2026] as const) {
      assert.equal(NEC(year, 59_999).reportable, false, `S5-01 ${year}`);
    }
    assert.equal(NEC(2025, 60_000).reportable, true, 'S5-02 2025');
    assert.equal(NEC(2026, 60_000).reportable, false, 'S5-02 2026');
    assert.equal(NEC(2025, 199_999).reportable, true, 'S5-03 2025');
    assert.equal(NEC(2026, 199_999).reportable, false, 'S5-03 2026');
    assert.equal(NEC(2025, 200_000).reportable, true, 'S5-04 2025');
    assert.equal(NEC(2026, 200_000).reportable, true, 'S5-04 2026');
    const misc = (year: 2025 | 2026, rentsCents: number) => evaluateMiscReportability({ taxYear: year, payload: miscPayload({ rentsCents }) });
    assert.equal(misc(2025, 59_999).reportable, false);
    assert.equal(misc(2026, 59_999).reportable, false);
    assert.equal(misc(2025, 60_000).reportable, true);
    assert.equal(misc(2026, 60_000).reportable, false);
    assert.equal(misc(2026, 199_999).reportable, false);
    assert.equal(misc(2026, 200_000).reportable, true);
  });

  it('S5-05 backup withholding overrides the reporting threshold', () => {
    assert.equal(NEC(2025, 120_000, 1).reportable, true);
    assert.equal(NEC(2026, 120_000, 1).reportable, true);
    const miscWh = miscPayload({ rentsCents: 120_000, federalTaxWithheldCents: 1 });
    assert.equal(evaluateMiscReportability({ taxYear: 2025, payload: miscWh }).reportable, true);
    assert.equal(evaluateMiscReportability({ taxYear: 2026, payload: miscWh }).reportable, true);
  });

  it('S5-06 1099-MISC Box 10 attorney gross proceeds stays $600 in TY2026', () => {
    const box10 = miscPayload({ grossAttorneyCents: 60_000 });
    assert.equal(evaluateMiscReportability({ taxYear: 2025, payload: box10 }).reportable, true);
    assert.equal(evaluateMiscReportability({ taxYear: 2026, payload: box10 }).reportable, true);
    assert.equal(evaluateMiscReportability({ taxYear: 2026, payload: miscPayload({ grossAttorneyCents: 59_999 }) }).reportable, false);
    assert.equal(getTaxYearRules(2025).miscMedicalThresholdCents, 60_000);
    assert.equal(getTaxYearRules(2026).miscMedicalThresholdCents, 200_000);
    assert.equal(evaluateMiscReportability({ taxYear: 2026, payload: miscPayload({ medicalHealthCents: 199_999 }) }).reportable, false);
    assert.equal(evaluateMiscReportability({ taxYear: 2026, payload: miscPayload({ medicalHealthCents: 200_000 }) }).reportable, true);
  });
});

describe('Suite 5.2 corporate exemption and exceptions', () => {
  it('S5-07 and S5-08 exempt C-corp and S-corp general vendor payments', () => {
    assert.equal(NEC(2025, 500_000, 0, { entityType: 'c-corp' }).reportable, false);
    assert.equal(NEC(2026, 500_000, 0, { entityType: 'c-corp' }).reportable, false);
    assert.equal(NEC(2025, 500_000, 0, { entityType: 's-corp' }).reason, 'CORP_EXEMPT');
    assert.equal(NEC(2026, 500_000, 0, { entityType: 's-corp' }).reportable, false);
  });

  it('S5-09 C-corp attorney fees stay reportable on 1099-NEC Box 1', () => {
    assert.equal(NEC(2025, 500_000, 0, { entityType: 'c-corp', paymentCategory: 'attorneys_fees' }).reportable, true);
    assert.equal(NEC(2026, 500_000, 0, { entityType: 'c-corp', paymentCategory: 'attorneys_fees' }).reportable, true);
  });

  it('S5-10 S-corp medical payments stay reportable on 1099-MISC Box 6', () => {
    const medical = miscPayload({ medicalHealthCents: 500_000 });
    assert.equal(evaluateMiscReportability({ taxYear: 2025, payload: medical, entityType: 's-corp' }).reportable, true);
    assert.equal(evaluateMiscReportability({ taxYear: 2026, payload: medical, entityType: 's-corp' }).reportable, true);
  });

  it('S5-11 LLC taxed as partnership remains reportable', () => {
    assert.equal(NEC(2025, 250_000, 0, { entityType: 'llc-partnership' }).reportable, true);
    assert.equal(NEC(2026, 250_000, 0, { entityType: 'llc-partnership' }).reportable, true);
  });

  it('S5-12 C-corp attorney gross proceeds stay reportable on 1099-MISC Box 10', () => {
    const proceeds = miscPayload({ grossAttorneyCents: 100_000 });
    assert.equal(evaluateMiscReportability({ taxYear: 2025, payload: proceeds, entityType: 'c-corp' }).reportable, true);
    assert.equal(evaluateMiscReportability({ taxYear: 2026, payload: proceeds, entityType: 'c-corp' }).reportable, true);
  });

  it('S5-13 C-corp legal fees of $1,500 are reportable in TY2025 and not in TY2026', () => {
    assert.equal(NEC(2025, 150_000, 0, { entityType: 'c-corp', paymentCategory: 'attorneys_fees' }).reportable, true);
    assert.equal(NEC(2026, 150_000, 0, { entityType: 'c-corp', paymentCategory: 'attorneys_fees' }).reportable, false);
  });

  it('preflight warns when an in-memory C-corp general NEC is exempt', () => {
    const store = createEmptyStore(2026);
    upsertPayer(store, { id: 'p1', legalName: 'Payer LLC', tin: '72-1234567', address: { street: '1 St', city: 'LC', state: 'LA', zip: '70601' }, irisTcc: 'A1B2C', phone: '3375550100' });
    upsertRecipient(store, { id: 'r1', legalName: 'Corp Vendor Inc', tin: '72-7654321', tinType: 'EIN', address: { street: '2 St', city: 'LC', state: 'LA', zip: '70601' }, w9Status: 'verified' });
    const rec = store.recipients[0];
    if (rec !== undefined) store.recipients[0] = { ...rec, entityType: 'c-corp' };
    recordForm(store, { id: 'f1', taxYear: 2026, payerId: 'p1', recipientId: 'r1', payload: { formType: '1099-NEC', nonemployeeCompCents: 500_000, federalTaxWithheldCents: 0 } });
    const rep = runPreflight(store, 2026, 'iris');
    assert.ok(rep.warnings.some((w) => w.code === 'CORP_1099_EXEMPT'));
  });
});
