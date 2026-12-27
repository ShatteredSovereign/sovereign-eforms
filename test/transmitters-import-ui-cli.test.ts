import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import {
  createEmptyStore,
  EformsError,
  EFW2_RECORD_LENGTH,
  exportEfw2,
  exportIrisXml,
  importAccountingApVendors,
  importFormsCsv,
  importPayrollW2Summaries,
  initStore,
  recordForm,
  renderDashboardHtml,
  renderRecipientCopyHtml,
  saveStore,
  startEformsServer,
  upsertPayer,
  upsertRecipient,
} from '../src/index.ts';
import { checkForUpdate } from '../src/cli/check-update.ts';
import { runCli } from '../src/cli/main.ts';
import { maybeEmitBuildAgeHint } from '../src/cli/update-notice.ts';

function buildFullStore() {
  const store = createEmptyStore(2026);
  upsertPayer(store, {
    id: 'p1',
    legalName: 'Infinite & Co <LLC>',
    tin: '00-0123456',
    address: { street: '100 Ryan St', city: 'Lake Charles', state: 'LA', zip: '70601' },
    irisTcc: 'A1B2C',
    phone: '337-555-0100',
    stateEmployerId: 'LA-777',
  });
  upsertRecipient(store, {
    id: 'r1',
    legalName: 'Jane\u202E O\'Connor',
    tin: '123-45-6789',
    tinType: 'SSN',
    address: { street: '200 Oak St', city: 'Lake Charles', state: 'LA', zip: '70601' },
    w9Status: 'verified',
  });
  recordForm(store, { id: 'f-nec', taxYear: 2026, payerId: 'p1', recipientId: 'r1', payload: { formType: '1099-NEC', nonemployeeCompCents: 350_000, federalTaxWithheldCents: 0, stateCode: 'LA', stateTaxWithheldCents: 0 } });
  recordForm(store, { id: 'f-misc', taxYear: 2026, payerId: 'p1', recipientId: 'r1', payload: { formType: '1099-MISC', rentsCents: 250_000, royaltiesCents: 0, otherIncomeCents: 0, medicalHealthCents: 0, grossAttorneyCents: 0, federalTaxWithheldCents: 0 } });
  recordForm(store, { id: 'f-int', taxYear: 2026, payerId: 'p1', recipientId: 'r1', payload: { formType: '1099-INT', interestIncomeCents: 5_000, earlyWithdrawalPenaltyCents: 0, federalTaxWithheldCents: 0, taxExemptInterestCents: 0 } });
  recordForm(store, { id: 'f-div', taxYear: 2026, payerId: 'p1', recipientId: 'r1', payload: { formType: '1099-DIV', ordinaryDividendsCents: 5_000, qualifiedDividendsCents: 2_500, totalCapitalGainCents: 0, federalTaxWithheldCents: 0 } });
  recordForm(store, { id: 'f-r', taxYear: 2026, payerId: 'p1', recipientId: 'r1', payload: { formType: '1099-R', grossDistributionCents: 100_000, taxableAmountCents: 100_000, federalTaxWithheldCents: 10_000, distributionCode: '7', iraSepSimple: false } });
  recordForm(store, { id: 'f-k', taxYear: 2026, payerId: 'p1', recipientId: 'r1', payload: { formType: '1099-K', grossAmountCents: 500_000, cardNotPresentCents: 100_000, transactionCount: 10, federalTaxWithheldCents: 0 } });
  recordForm(store, { id: 'f-1098', taxYear: 2026, payerId: 'p1', recipientId: 'r1', payload: { formType: '1098', mortgageInterestCents: 400_000, outstandingPrincipalCents: 10_000_000, mortgageInsuranceCents: 0, pointsPaidCents: 0, propertyTaxCents: 0 } });
  recordForm(store, {
    id: 'f-w2',
    taxYear: 2026,
    payerId: 'p1',
    recipientId: 'r1',
    payload: {
      formType: 'W-2',
      wagesTipsOtherCents: 9_000_000,
      federalIncomeTaxWithheldCents: 1_200_000,
      socialSecurityWagesCents: 9_000_000,
      socialSecurityTaxWithheldCents: 558_000,
      medicareWagesCents: 9_000_000,
      medicareTaxWithheldCents: 130_500,
      socialSecurityTipsCents: 0,
      allocatedTipsCents: 0,
      dependentCareBenefitsCents: 0,
      nonqualifiedPlansCents: 0,
      box12: [],
      statutoryEmployee: false,
      retirementPlan: false,
      thirdPartySickPay: false,
      stateCode: 'LA',
      stateWagesCents: 9_000_000,
      stateIncomeTaxCents: 270_000,
    },
  });
  return store;
}

describe('transmitters, importers, calibrated copies, Web UI & CLI', () => {
  it('exports deterministic, XML-escaped, bidi-safe IRS IRIS XML with CF/SF and SHA-256 manifest', () => {
    const store = buildFullStore();
    const run1 = exportIrisXml(store, 2026);
    const run2 = exportIrisXml(store, 2026);
    assert.equal(run1.xml, run2.xml);
    assert.equal(run1.manifest.sha256, run2.manifest.sha256);
    assert.equal(run1.manifest.formCount, 7);
    assert.deepEqual(run1.manifest.cfsfStates, ['LA']);
    assert.ok(run1.xml.includes('Infinite &amp; Co LLC'));
    assert.ok(run1.xml.includes('<PersonLastNm>OConnor</PersonLastNm>'));
    assert.ok(!run1.xml.includes('\u202E'));
    assert.ok(run1.xml.includes('<CFSFElectionStateCd>LA</CFSFElectionStateCd>'));
    assert.ok(run1.xml.includes('<Form1098Detail>'));
    assert.ok(run1.xml.includes('xmlns="urn:us:gov:treasury:irs:ir"'));
    assert.equal(run1.form1096.formCount, 7);
    assert.ok(!JSON.stringify(run1.form1096).includes('000123456'));
  });

  it('exports exact 512-byte SSA EFW2 records (RA, RE, RW, RS, RT, RF) balanced to W-3', () => {
    const store = buildFullStore();
    const res = exportEfw2(store, 'p1', 2026);
    assert.equal(res.lines.length, 6);
    assert.equal(res.lines[0]?.slice(0, 2), 'RA');
    assert.equal(res.lines[1]?.slice(0, 2), 'RE');
    assert.equal(res.lines[2]?.slice(0, 2), 'RW');
    assert.equal(res.lines[3]?.slice(0, 2), 'RS');
    assert.equal(res.lines[4]?.slice(0, 2), 'RT');
    assert.equal(res.lines[5]?.slice(0, 2), 'RF');
    for (const line of res.lines) {
      assert.equal(line.length, EFW2_RECORD_LENGTH);
    }
    assert.equal(res.w3Summary.w2Count, 1);
    assert.equal(res.w3Summary.wagesTipsOtherCents, 9_000_000);
    assert.throws(() => exportEfw2(store, 'unknown-payer', 2026), EformsError);
  });

  it('imports CSV and Sovereign Accounting / Payroll JSON bridges cleanly', () => {
    const store = createEmptyStore(2026);
    upsertPayer(store, { id: 'p1', legalName: 'Co', tin: '81-2345678', address: { street: '1 St', city: 'LC', state: 'LA', zip: '70601' }, irisTcc: 'A1B2C' });
    const csv = [
      'recipient_id,legal_name,tin,tin_type,street,city,state,zip,w9_status,form_id,form_type,amount,wages,fed_tax,state_code,state_tax',
      'v1,Acme Vendor,72-1112222,EIN,10 Main,LC,LA,70601,verified,nec-csv-1,1099-NEC,2500.00,0,0,LA,0',
      'e1,Bob Emp,234-56-7890,SSN,20 Main,LC,LA,70601,verified,w2-csv-1,W-2,0,50000.00,5000.00,LA,1500.00',
    ].join('\n');
    const csvRes = importFormsCsv(store, 'p1', 2026, csv);
    assert.equal(csvRes.recipientsImported, 2);
    assert.equal(csvRes.formsImported, 2);
    assert.throws(() => importFormsCsv(store, 'p1', 2026, 'header_only'), EformsError);

    const apCount = importAccountingApVendors(store, 'p1', 2026, [{
      vendorId: 'v-ap',
      legalName: 'Bridge Vendor',
      tin: '72-3334444',
      tinType: 'EIN',
      address: { street: '30 Main', city: 'LC', state: 'LA', zip: '70601' },
      w9Status: 'verified',
      nonemployeeCompCents: 400_000,
      federalTaxWithheldCents: 0,
      stateCode: 'LA',
      stateTaxWithheldCents: 0,
    }]);
    assert.equal(apCount, 1);

    const prCount = importPayrollW2Summaries(store, 'p1', 2026, [{
      employeeId: 'e-pr',
      legalName: 'Bridge Emp',
      ssn: '345-67-8901',
      address: { street: '40 Main', city: 'LC', state: 'LA', zip: '70601' },
      wagesTipsOtherCents: 6_000_000,
      federalIncomeTaxWithheldCents: 800_000,
      socialSecurityWagesCents: 6_000_000,
      socialSecurityTaxWithheldCents: 372_000,
      medicareWagesCents: 6_000_000,
      medicareTaxWithheldCents: 87_000,
      stateCode: 'LA',
      stateWagesCents: 6_000_000,
      stateIncomeTaxCents: 180_000,
    }]);
    assert.equal(prCount, 1);
  });

  it('renders calibrated Copy B / Copy 2 HTML and serves loopback Web UI without leaking raw TINs', async () => {
    const store = buildFullStore();
    const payer = store.payers[0]!;
    const rec = store.recipients[0]!;
    for (const f of store.forms) {
      const maskedHtml = renderRecipientCopyHtml(f, payer, rec, { offsetXMm: 2.5, offsetYMm: -1.5, maskRecipientTin: true });
      assert.ok(maskedHtml.includes('translate(2.5mm, -1.5mm)'));
      assert.ok(maskedHtml.includes('***-**-6789'));
      assert.ok(!maskedHtml.includes('123-45-6789'));
    }
    const unmaskedHtml = renderRecipientCopyHtml(store.forms[0]!, payer, rec, { maskRecipientTin: false });
    assert.ok(unmaskedHtml.includes('123-45-6789'));

    const dash = renderDashboardHtml(store, 'Test Firm');
    assert.ok(dash.includes('sov-crown'));
    assert.ok(!dash.includes('123456789'));

    const dir = mkdtempSync(join(tmpdir(), 'sef-ui-'));
    try {
      const s = initStore(dir, 2026);
      Object.assign(s, store);
      saveStore(dir, s);
      const { server, url } = await startEformsServer({ dataDir: dir, port: 0 });
      try {
        assert.equal((await fetch(url)).status, 200);
        assert.equal((await fetch(`${url}/api/manifest`)).status, 200);
        assert.equal((await fetch(`${url}/api/summary`)).status, 200);
        assert.equal((await fetch(`${url}/api/preflight`)).status, 200);
        assert.equal((await fetch(`${url}/api/export/iris`)).status, 200);
        assert.equal((await fetch(`${url}/api/export/efw2?payerId=p1`)).status, 200);
        assert.equal((await fetch(`${url}/api/copy/f-nec?x=1&y=2`)).status, 200);
        assert.equal((await fetch(`${url}/api/copy/missing`)).status, 404);
        assert.equal((await fetch(`${url}/nope`)).status, 404);
        assert.equal((await fetch(url, { method: 'POST' })).status, 405);
        assert.equal((await fetch(`${url}/api/entity-profile`)).status, 200);
      } finally {
        await new Promise((r) => server.close(r));
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('runs CLI commands, offline >90-day build-age hint, and manual check-update cleanly', async () => {
    const hints: string[] = [];
    const oldNow = Date.parse('2027-06-01T00:00:00Z');
    assert.equal(maybeEmitBuildAgeHint(true, false, (l) => hints.push(l), oldNow), true);
    assert.equal(hints.length, 1);
    assert.equal(maybeEmitBuildAgeHint(false, false, (l) => hints.push(l), oldNow), false);
    assert.equal(maybeEmitBuildAgeHint(true, true, (l) => hints.push(l), oldNow), false);

    const up = await checkForUpdate(() => Promise.resolve(new Response(JSON.stringify({ version: '0.2.0' }), { status: 200 })));
    assert.equal(up.updateAvailable, true);
    const same = await checkForUpdate(() => Promise.resolve(new Response(JSON.stringify({ version: '0.1.0' }), { status: 200 })));
    assert.equal(same.updateAvailable, false);
    const errRes = await checkForUpdate(() => Promise.resolve(new Response('', { status: 503 })));
    assert.equal(errRes.latestVersion, null);
    const offline = await checkForUpdate(() => Promise.reject(new Error('offline')));
    assert.equal(offline.latestVersion, null);

    const dir = mkdtempSync(join(tmpdir(), 'sef-cli-'));
    try {
      const out: string[] = [];
      const err: string[] = [];
      assert.equal(await runCli(['help'], (s) => out.push(s), (s) => err.push(s)), 0);
      assert.equal(await runCli(['feedback'], (s) => out.push(s), (s) => err.push(s)), 0);
      assert.equal(await runCli(['init', '--data-dir', dir, '--year', '2026'], (s) => out.push(s), (s) => err.push(s)), 0);
      assert.equal(await runCli(['payer', '--data-dir', dir, '--id', 'p1', '--name', 'CLI Co', '--ein', '81-2345678', '--street', '1 St', '--city', 'LC', '--state', 'LA', '--zip', '70601', '--tcc', 'A1B2C', '--phone', '3375550100'], (s) => out.push(s), (s) => err.push(s)), 0);
      assert.ok(!out.join('').includes('812345678'));
      const csvFile = join(dir, 'in.csv');
      writeFileSync(csvFile, 'recipient_id,legal_name,tin,tin_type,street,city,state,zip,w9_status,form_id,form_type,amount,wages,fed_tax,state_code\nr1,Jane,123-45-6789,SSN,2 St,LC,LA,70601,verified,n1,1099-NEC,3000.00,0,0,LA\ne1,Bob,234-56-7890,SSN,3 St,LC,LA,70601,verified,w1,W-2,0,50000.00,5000.00,LA\n');
      assert.equal(await runCli(['import-csv', '--data-dir', dir, '--payer', 'p1', '--file', csvFile], (s) => out.push(s), (s) => err.push(s)), 0);
      assert.equal(await runCli(['preflight', '--data-dir', dir, '--channel', 'all'], (s) => out.push(s), (s) => err.push(s)), 0);
      const xmlOut = join(dir, 'out.xml');
      assert.equal(await runCli(['export-iris', '--data-dir', dir, '--out', xmlOut, '--test', 'P'], (s) => out.push(s), (s) => err.push(s)), 0);
      assert.ok(readFileSync(xmlOut, 'utf8').includes('<IRTransmission'));
      const efwOut = join(dir, 'out.efw2');
      assert.equal(await runCli(['export-efw2', '--data-dir', dir, '--payer', 'p1', '--out', efwOut], (s) => out.push(s), (s) => err.push(s)), 0);
      assert.ok(readFileSync(efwOut, 'utf8').startsWith('RA'));
      assert.equal(await runCli(['payer', '--data-dir', dir], (s) => out.push(s), (s) => err.push(s)), 1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
