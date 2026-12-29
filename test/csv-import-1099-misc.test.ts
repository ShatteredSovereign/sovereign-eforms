import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createEmptyStore, importFormsCsv, upsertPayer } from '../src/index.ts';

describe('1099-MISC CSV import', () => {
  it('imports 1099-MISC rows with explicit box columns and fallback amount', () => {
    const store = createEmptyStore(2026);
    upsertPayer(store, {
      id: 'p1',
      legalName: 'Synthetic Payer LLC',
      tin: '99-0000001',
      address: { street: '100 Main St', city: 'Lake Charles', state: 'LA', zip: '70601' },
    });
    const csv = [
      'form_id,recipient_id,legal_name,tin,tin_type,entity_type,street,city,state,zip,form_type,payment_category,amount,rents,royalties,other_income,medical_health,gross_attorney,fed_tax,state_code,state_tax,w9_status',
      'M1,R1,Landlord LLC,99-0000101,EIN,partnership,1 Oak St,Lake Charles,LA,70601,1099-MISC,general,12000.00,,,,,,,,0.00,verified',
      'M2,R2,Clinic PA,99-0000102,EIN,c-corp,2 Pine St,Lake Charles,LA,70601,1099-MISC,medical,3500.00,,,,,,,,0.00,verified',
      'M3,R3,Law Firm LLP,99-0000103,EIN,partnership,3 Elm St,Lake Charles,LA,70601,1099-MISC,attorneys_fees,8000.00,,,,,,,,0.00,verified',
      'M4,R4,Royalty Trust,99-0000104,EIN,partnership,4 Bay St,Lake Charles,LA,70601,1099-MISC,general,,1000.00,2500.00,500.00,0.00,0.00,150.00,LA,50.00,verified',
    ].join('\n') + '\n';
    const summary = importFormsCsv(store, 'p1', 2026, csv);
    assert.equal(summary.recipientsImported, 4);
    assert.equal(summary.formsImported, 4);
    assert.equal(store.forms.length, 4);
    const m1 = store.forms.find((f) => f.id === 'M1');
    assert.equal(m1?.payload.formType, '1099-MISC');
    if (m1?.payload.formType === '1099-MISC') assert.equal(m1.payload.rentsCents, 1_200_000);
    const m2 = store.forms.find((f) => f.id === 'M2');
    if (m2?.payload.formType === '1099-MISC') assert.equal(m2.payload.medicalHealthCents, 350_000);
    const m3 = store.forms.find((f) => f.id === 'M3');
    if (m3?.payload.formType === '1099-MISC') assert.equal(m3.payload.grossAttorneyCents, 800_000);
    const m4 = store.forms.find((f) => f.id === 'M4');
    if (m4?.payload.formType === '1099-MISC') {
      assert.equal(m4.payload.rentsCents, 100_000);
      assert.equal(m4.payload.royaltiesCents, 250_000);
      assert.equal(m4.payload.otherIncomeCents, 50_000);
      assert.equal(m4.payload.federalTaxWithheldCents, 15_000);
      assert.equal(m4.payload.stateCode, 'LA');
      assert.equal(m4.payload.stateTaxWithheldCents, 5_000);
    }
  });
});
