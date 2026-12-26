/**
 * Stress benchmark: 1,000 1099-NEC forms -> IRS IRIS XML + 500 W-2 forms -> 512-byte SSA EFW2.
 */
import assert from 'node:assert/strict';
import {
  createEmptyStore,
  EFW2_RECORD_LENGTH,
  exportEfw2,
  exportIrisXml,
  recordForm,
  upsertPayer,
  upsertRecipient,
  verifyAuditChain,
} from '../dist/index.js';

const t0 = performance.now();
const store = createEmptyStore(2026);
upsertPayer(store, {
  id: 'p1',
  legalName: 'Gulf Coast Enterprise LLC',
  tin: '72-9876543',
  address: { street: '500 Lakeshore Dr', city: 'Lake Charles', state: 'LA', zip: '70601' },
  irisTcc: 'Z9Y8X',
  phone: '3375550199',
  stateEmployerId: 'LA-998877',
});

for (let i = 1; i <= 1000; i++) {
  const recId = `v${i}`;
  const serial = String(i).padStart(4, '0');
  upsertRecipient(store, {
    id: recId,
    legalName: `Contractor ${i} LLC`,
    tin: `12345${serial}`,
    tinType: 'SSN',
    address: { street: `${i} Market St`, city: 'Lake Charles', state: 'LA', zip: '70601' },
    w9Status: 'verified',
  });
  recordForm(store, {
    id: `nec-${i}`,
    taxYear: 2026,
    payerId: 'p1',
    recipientId: recId,
    payload: {
      formType: '1099-NEC',
      nonemployeeCompCents: 250_000 + i * 100,
      federalTaxWithheldCents: 0,
      stateCode: 'LA',
      stateTaxWithheldCents: 0,
    },
  });
}

for (let i = 1; i <= 500; i++) {
  const empId = `e${i}`;
  const serial = String(2000 + i).padStart(4, '0');
  upsertRecipient(store, {
    id: empId,
    legalName: `Employee ${i}`,
    tin: `23456${serial}`,
    tinType: 'SSN',
    address: { street: `${i} Bayou Rd`, city: 'Lake Charles', state: 'LA', zip: '70601' },
    w9Status: 'verified',
  });
  recordForm(store, {
    id: `w2-${i}`,
    taxYear: 2026,
    payerId: 'p1',
    recipientId: empId,
    payload: {
      formType: 'W-2',
      wagesTipsOtherCents: 7_500_000,
      federalIncomeTaxWithheldCents: 1_100_000,
      socialSecurityWagesCents: 7_500_000,
      socialSecurityTaxWithheldCents: 465_000,
      medicareWagesCents: 7_500_000,
      medicareTaxWithheldCents: 108_750,
      socialSecurityTipsCents: 0,
      allocatedTipsCents: 0,
      dependentCareBenefitsCents: 0,
      nonqualifiedPlansCents: 0,
      box12: [{ code: 'D', amountCents: 500_000 }],
      statutoryEmployee: false,
      retirementPlan: true,
      thirdPartySickPay: false,
      stateCode: 'LA',
      stateWagesCents: 7_500_000,
      stateIncomeTaxCents: 225_000,
    },
  });
}

const tIris0 = performance.now();
const iris = exportIrisXml(store, 2026, { testCd: 'P' });
const tIrisMs = performance.now() - tIris0;
assert.equal(iris.manifest.formCount, 1000);
assert.deepEqual(iris.manifest.cfsfStates, ['LA']);

const tEfw0 = performance.now();
const efw2 = exportEfw2(store, 'p1', 2026);
const tEfwMs = performance.now() - tEfw0;
assert.equal(efw2.manifest.employeeCount, 500);
assert.equal(efw2.lines.length, 2 + 500 * 2 + 2);
for (const line of efw2.lines) {
  assert.equal(line.length, EFW2_RECORD_LENGTH);
}
assert.equal(efw2.w3Summary.wagesTipsOtherCents, 500 * 7_500_000);
assert.equal(verifyAuditChain(store), true);

const totalMs = performance.now() - t0;
console.log(`stress: PASS — 1,000 1099-NEC -> IRIS XML (${tIrisMs.toFixed(1)}ms) + 500 W-2 -> 512-byte EFW2 (${tEfwMs.toFixed(1)}ms), total ${totalMs.toFixed(1)}ms`);
