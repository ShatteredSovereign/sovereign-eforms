import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import {
  correctForm,
  createEmptyStore,
  EformsError,
  exportEfw2,
  exportIrisXml,
  importAccountingApVendors,
  importFormsCsv,
  importPayrollW2Summaries,
  initStore,
  loadStore,
  recordForm,
  renderDashboardHtml,
  renderRecipientCopyHtml,
  renderSovereignCrownSvg,
  runPreflight,
  saveStore,
  startEformsServer,
  upsertPayer,
  upsertRecipient,
} from '../src/index.ts';
import { parseCliArgs } from '../src/cli/args.ts';
import { runCli } from '../src/cli/main.ts';
import { computeBuildAgeDays } from '../src/cli/update-notice.ts';

describe('adversarial edge cases & branch coverage', () => {
  it('covers store updates, missing store, duplicate IDs, and missing payer/recipient refs', () => {
    const dir = mkdtempSync(join(tmpdir(), 'sef-adv-'));
    try {
      assert.throws(() => loadStore(dir), EformsError);
      const s = initStore(dir, 2025);
      upsertPayer(s, { id: 'p1', legalName: 'First Name', tin: '81-2345678', address: { street: '1 St', city: 'LC', state: 'LA', zip: '70601' }, irisTcc: 'A1B2C', bsoUserId: 'BSO1', phone: '3375550100', cfsfEnabled: false });
      upsertPayer(s, { id: 'p1', legalName: 'Updated Name', tin: '81-2345678', address: { street: '1 St', city: 'LC', state: 'LA', zip: '70601' }, irisTcc: 'A1B2C', phone: '3375550100', cfsfEnabled: false });
      assert.equal(s.payers.length, 1);
      assert.equal(s.payers[0]?.legalName, 'Updated Name');

      upsertRecipient(s, { id: 'r1', legalName: 'Rec 1', tin: '123-45-6789', tinType: 'SSN', address: { street: '2 St', city: 'LC', state: 'LA', zip: '70601' }, w9Status: 'pending' });
      upsertRecipient(s, { id: 'r1', legalName: 'Rec 1 Updated', tin: '123-45-6789', tinType: 'SSN', address: { street: '2 St', city: 'LC', state: 'LA', zip: '70601' }, w9Status: 'verified' });
      assert.equal(s.recipients.length, 1);

      recordForm(s, { id: 'f1', taxYear: 2025, payerId: 'p1', recipientId: 'r1', payload: { formType: '1099-NEC', nonemployeeCompCents: 100_000, federalTaxWithheldCents: 0, stateCode: 'TX' } });
      assert.throws(() => recordForm(s, { id: 'f1', taxYear: 2025, payerId: 'p1', recipientId: 'r1', payload: { formType: '1099-NEC', nonemployeeCompCents: 100_000, federalTaxWithheldCents: 0 } }), EformsError);
      assert.throws(() => recordForm(s, { id: 'f2', taxYear: 2025, payerId: 'nope', recipientId: 'r1', payload: { formType: '1099-NEC', nonemployeeCompCents: 100_000, federalTaxWithheldCents: 0 } }), EformsError);
      assert.throws(() => recordForm(s, { id: 'f3', taxYear: 2025, payerId: 'p1', recipientId: 'nope', payload: { formType: '1099-NEC', nonemployeeCompCents: 100_000, federalTaxWithheldCents: 0 } }), EformsError);
      assert.throws(() => correctForm(s, 'f1', 'f1', { formType: '1099-NEC', nonemployeeCompCents: 200_000, federalTaxWithheldCents: 0 }), EformsError);

      // Export IRIS with cfsfEnabled = false (exercises CFSFInd = 0)
      const iris = exportIrisXml(s, 2025, { testCd: 'P' });
      assert.ok(iris.xml.includes('<CFSFElectionInd>0</CFSFElectionInd>'));
      assert.deepEqual(iris.manifest.cfsfStates, []);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('covers missing payer/recipient refs and blank names in preflight', () => {
    const s = createEmptyStore(2026);
    s.payers.push({ id: 'p1', legalName: '   ', tin: '812345678', tinType: 'EIN', address: { street: '1', city: 'LC', state: 'LA', zip: '70601' }, irisTcc: 'A1B2C', cfsfEnabled: true });
    s.recipients.push({ id: 'r1', legalName: '   ', tin: '123456789', tinType: 'SSN', address: { street: '2', city: 'LC', state: 'LA', zip: '70601' }, w9Status: 'verified', backupWithholdingRequired: false });
    s.forms.push(
      { id: 'f1', taxYear: 2026, payerId: 'p1', recipientId: 'r1', status: 'original', isCorrection: false, createdAt: '2026-01-01T00:00:00Z', payload: { formType: '1099-NEC', nonemployeeCompCents: 300_000, federalTaxWithheldCents: 0 } },
      { id: 'f2', taxYear: 2026, payerId: 'ghost-p', recipientId: 'ghost-r', status: 'original', isCorrection: false, createdAt: '2026-01-01T00:00:00Z', payload: { formType: '1099-NEC', nonemployeeCompCents: 300_000, federalTaxWithheldCents: 0 } },
    );
    const rep = runPreflight(s, 2026, 'iris');
    assert.equal(rep.ok, false);
    assert.ok(rep.blockers.some((b) => b.code === 'PAYER_NAME_MISSING'));
    assert.ok(rep.blockers.some((b) => b.code === 'RECIPIENT_NAME_MISSING'));
    assert.ok(rep.blockers.some((b) => b.code === 'PAYER_MISSING'));
    assert.ok(rep.blockers.some((b) => b.code === 'RECIPIENT_MISSING'));
  });

  it('covers CSV defaults, recipient-only rows, and suite bridges without optional state fields', () => {
    const s = createEmptyStore(2026);
    upsertPayer(s, { id: 'p1', legalName: 'Co', tin: '81-2345678', address: { street: '1 St', city: 'LC', state: 'LA', zip: '70601' }, irisTcc: 'A1B2C' });
    const csv = [
      'recipient_id,legal_name,tin,tin_type,street,city,state,zip,w9_status,form_id,form_type,amount,wages,fed_tax,ss_wages,ss_tax,medicare_wages,medicare_tax',
      'v1,No Form Vendor,123-45-6789,SSN,10 Main,LC,LA,70601,pending,,1099-NEC,,,,,,,',
      'v2,Simple NEC,912-70-1234,ITIN,11 Main,LC,LA,70601,verified,n-simple,1099-NEC,2500.00,,,,,,',
      'e1,No State W2,234-56-7890,SSN,12 Main,LC,LA,70601,verified,w-simple,W-2,,40000.00,4000.00,40000.00,2480.00,40000.00,580.00',
    ].join('\n');
    const res = importFormsCsv(s, 'p1', 2026, csv);
    assert.equal(res.recipientsImported, 3);
    assert.equal(res.formsImported, 2);

    const efw2 = exportEfw2(s, 'p1', 2026);
    // No RS record when stateCode is omitted: RA, RE, RW, RT, RF = 5 lines
    assert.equal(efw2.lines.length, 5);

    importAccountingApVendors(s, 'p1', 2026, [{
      vendorId: 'v-nostate',
      legalName: 'No State LLC',
      tin: '72-5556666',
      tinType: 'EIN',
      address: { street: '1 St', city: 'LC', state: 'TX', zip: '77001' },
      w9Status: 'verified',
      nonemployeeCompCents: 300_000,
      federalTaxWithheldCents: 0,
    }]);
    importPayrollW2Summaries(s, 'p1', 2026, [{
      employeeId: 'e-nostate',
      legalName: 'No State Emp',
      ssn: '345-67-8901',
      address: { street: '2 St', city: 'LC', state: 'TX', zip: '77001' },
      wagesTipsOtherCents: 5_000_000,
      federalIncomeTaxWithheldCents: 500_000,
      socialSecurityWagesCents: 5_000_000,
      socialSecurityTaxWithheldCents: 310_000,
      medicareWagesCents: 5_000_000,
      medicareTaxWithheldCents: 72_500,
    }]);
    assert.equal(s.forms.length, 4);
  });

  it('covers UI empty state, clean preflight, NaN crown/offsets, server 400 error, and CLI flag edges', async () => {
    assert.ok(renderSovereignCrownSvg(Number.NaN).includes('width="28"'));
    assert.equal(computeBuildAgeDays(Number.NaN), 0);

    const empty = createEmptyStore(2026);
    const emptyHtml = renderDashboardHtml(empty);
    assert.ok(emptyHtml.includes('No recipients loaded yet.'));

    upsertPayer(empty, { id: 'p1', legalName: 'Clean Co', tin: '81-2345678', address: { street: '1 St', city: 'LC', state: 'LA', zip: '70601' }, irisTcc: 'A1B2C' });
    upsertRecipient(empty, { id: 'r1', legalName: 'Pending Rec', tin: '123-45-6789', tinType: 'SSN', address: { street: '2 St', city: 'LC', state: 'LA', zip: '70601' }, w9Status: 'pending' });
    recordForm(empty, { id: 'n1', taxYear: 2026, payerId: 'p1', recipientId: 'r1', payload: { formType: '1099-NEC', nonemployeeCompCents: 300_000, federalTaxWithheldCents: 0 } });
    const withBwh = renderDashboardHtml(empty);
    assert.ok(withBwh.includes('24% backup withholding'));

    const copyNaN = renderRecipientCopyHtml(empty.forms[0]!, empty.payers[0]!, empty.recipients[0]!, { offsetXMm: Number.NaN, offsetYMm: 999 });
    assert.ok(copyNaN.includes('translate(0mm, 50mm)'));

    const parsedEmpty = parseCliArgs([]);
    assert.equal(parsedEmpty.command, 'help');
    assert.throws(() => parseCliArgs(['preflight', 'ignored', '--channel', 'iris']), EformsError);
    const parsedBool = parseCliArgs(['preflight', '--flag-only', '--channel', 'iris']);
    assert.equal(parsedBool.flags.get('flag-only'), 'true');
    assert.equal(parsedBool.flags.get('channel'), 'iris');

    const dir = mkdtempSync(join(tmpdir(), 'sef-srv-err-'));
    try {
      const s = initStore(dir, 2026);
      saveStore(dir, s);
      const { server, url } = await startEformsServer({ dataDir: dir, port: 0 });
      try {
        assert.equal((await fetch(`${url}/eforms`)).status, 200);
        // Preflight blocked -> 400 JSON error
        assert.equal((await fetch(`${url}/api/export/iris`)).status, 400);
        assert.equal((await fetch(`${url}/api/export/efw2`)).status, 400);
      } finally {
        await new Promise((r) => server.close(r));
      }
      const out: string[] = [];
      const err: string[] = [];
      assert.equal(await runCli(['init', '--data-dir', dir], (t) => out.push(t), (t) => err.push(t)), 0);
      assert.equal(await runCli(['preflight', '--data-dir', dir, '--channel', 'iris'], (t) => out.push(t), (t) => err.push(t)), 0);
      assert.equal(await runCli(['preflight', '--data-dir', dir, '--channel', 'efw2'], (t) => out.push(t), (t) => err.push(t)), 0);
      assert.equal(await runCli(['payer', '--data-dir', dir, '--id', 'p1', '--name', 'X', '--ein', '81-2345678', '--street', '1', '--city', 'LC', '--state', 'LA', '--zip', '70601', '--bso', 'B1'], (t) => out.push(t), (t) => err.push(t)), 0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
