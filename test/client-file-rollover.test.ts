/**
 * Client-file binding, v1->v2 migration, YoY rollover, unknown payload keys,
 * and masked client-archive export with SHA-256 verification.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import {
  bindPayerClient,
  buildClient1096Totals,
  buildClientW3Summaries,
  clientArchivePath,
  correctForm,
  createEmptyStore,
  EformsError,
  encryptVaultPayload,
  EFORMS_STORE_AAD,
  exportClientEformsArchive,
  filingBelongsToClient,
  hashClientArchiveFile,
  importAccountingApVendors,
  importPayrollW2Summaries,
  listClientFilings,
  listClientPayers,
  listClientRecipients,
  listClientYears,
  loadStore,
  migrateStore,
  optionalSafeId,
  recordForm,
  storeNeedsMigration,
  rolloverClientYear,
  saveStore,
  upsertPayer,
  upsertRecipient,
  verifyAuditChain,
} from '../src/index.ts';
import { runCli } from '../src/cli/main.ts';

const ADDR = { street: '100 Main St', city: 'Lake Charles', state: 'LA', zip: '70601' };
const PAYER_TIN = '812345678';
const RECIPIENT_TIN = '123456789';

function seedClientStore(year: 2025 | 2026 = 2025) {
  const store = createEmptyStore(year);
  upsertPayer(store, {
    id: 'p1',
    legalName: 'Bayou Services LLC',
    tin: '81-2345678',
    address: ADDR,
    irisTcc: 'A1B2C',
    clientId: 'client-a',
    engagementId: 'eng-1',
  });
  upsertRecipient(store, {
    id: 'r1',
    legalName: 'Jane Contractor',
    tin: '123-45-6789',
    tinType: 'SSN',
    address: ADDR,
    w9Status: 'verified',
    entityType: 'individual',
    clientId: 'client-a',
  });
  recordForm(store, {
    id: 'nec-2025-r1',
    taxYear: year,
    payerId: 'p1',
    recipientId: 'r1',
    payload: { formType: '1099-NEC', nonemployeeCompCents: 350_000, federalTaxWithheldCents: 0 },
  });
  return store;
}

describe('client-file linking, YoY rollover, schema migration, and binder export', () => {
  it('inherits payer.clientId onto filings and fails closed on clientId conflict', () => {
    const store = seedClientStore(2026);
    const inherited = store.forms[0];
    assert.equal(inherited?.clientId, 'client-a');
    assert.equal(inherited?.engagementId, 'eng-1');
    assert.throws(
      () => recordForm(store, {
        id: 'nec-conflict',
        taxYear: 2026,
        payerId: 'p1',
        recipientId: 'r1',
        clientId: 'client-b',
        payload: { formType: '1099-NEC', nonemployeeCompCents: 100_000, federalTaxWithheldCents: 0 },
      }),
      (err: unknown) => err instanceof EformsError && err.code === 'INVALID_INPUT',
    );
    const explicit = recordForm(store, {
      id: 'nec-explicit',
      taxYear: 2026,
      payerId: 'p1',
      recipientId: 'r1',
      clientId: 'client-a',
      payload: { formType: '1099-NEC', nonemployeeCompCents: 200_000, federalTaxWithheldCents: 0 },
    });
    assert.equal(explicit.clientId, 'client-a');
    const corrected = correctForm(store, 'nec-2025-r1', 'nec-2025-r1-c', {
      formType: '1099-NEC',
      nonemployeeCompCents: 360_000,
      federalTaxWithheldCents: 0,
    });
    assert.equal(corrected.clientId, 'client-a');
  });

  it('queries payers, recipients, filings, and years by clientId', () => {
    const store = seedClientStore(2025);
    recordForm(store, {
      id: 'nec-2026-r1',
      taxYear: 2026,
      payerId: 'p1',
      recipientId: 'r1',
      payload: { formType: '1099-NEC', nonemployeeCompCents: 400_000, federalTaxWithheldCents: 0 },
    });
    assert.equal(listClientPayers(store, 'client-a').length, 1);
    assert.equal(listClientRecipients(store, 'client-a').length, 1);
    assert.equal(listClientFilings(store, 'client-a').length, 2);
    assert.equal(listClientFilings(store, 'client-a', 2025).length, 1);
    assert.deepEqual(listClientYears(store, 'client-a'), [2025, 2026]);
    assert.throws(() => listClientFilings(store, '../escape'), EformsError);
    assert.equal(optionalSafeId('  ', 'clientId'), undefined);
    const unbound = { ...store.forms[0]! };
    delete (unbound as { clientId?: string }).clientId;
    assert.equal(filingBelongsToClient(store, unbound, 'client-a'), false);
    assert.throws(() => bindPayerClient(store, 'missing', 'client-a'), EformsError);
    assert.throws(
      () => recordForm(store, {
        id: 'nec-eng-conflict',
        taxYear: 2025,
        payerId: 'p1',
        recipientId: 'r1',
        engagementId: 'eng-other',
        payload: { formType: '1099-NEC', nonemployeeCompCents: 100_000, federalTaxWithheldCents: 0 },
      }),
      EformsError,
    );
  });

  it('rolls a client year forward idempotently without mutating prior-year forms', () => {
    const store = seedClientStore(2025);
    const prior = structuredClone(store.forms);
    const first = rolloverClientYear(store, { clientId: 'client-a', fromYear: 2025, toYear: 2026 });
    assert.equal(first.alreadyRolledOver, false);
    assert.deepEqual(first.record.carriedPayerIds, ['p1']);
    assert.deepEqual(first.record.carriedRecipientIds, ['r1']);
    assert.equal(store.settings.taxYear, 2026);
    assert.deepEqual(store.forms, prior);
    assert.equal(store.payers[0]?.tin, PAYER_TIN);
    assert.equal(store.recipients[0]?.w9Status, 'verified');
    assert.equal(store.recipients[0]?.entityType, 'individual');
    assert.equal(verifyAuditChain(store), true);
    assert.ok(!JSON.stringify(store.auditLog).includes(PAYER_TIN));
    assert.ok(!JSON.stringify(store.auditLog).includes(RECIPIENT_TIN));

    const second = rolloverClientYear(store, { clientId: 'client-a', fromYear: 2025, toYear: 2026 });
    assert.equal(second.alreadyRolledOver, true);
    assert.equal(store.forms.length, prior.length);
    assert.equal(store.rollovers.length, 1);

    upsertRecipient(store, {
      id: 'r2',
      legalName: 'New Vendor',
      tin: '345-67-8901',
      tinType: 'SSN',
      address: ADDR,
      w9Status: 'pending',
      clientId: 'client-a',
    });
    const third = rolloverClientYear(store, { clientId: 'client-a', fromYear: 2025, toYear: 2026 });
    assert.equal(third.alreadyRolledOver, false);
    assert.deepEqual(third.addedRecipientIds, ['r2']);
    assert.equal(store.forms.length, prior.length);
    assert.throws(() => rolloverClientYear(store, { fromYear: 2026, toYear: 2025 }), EformsError);
    const whole = rolloverClientYear(store, { fromYear: 2025, toYear: 2026 });
    assert.equal(whole.alreadyRolledOver, false);
    assert.ok(whole.record.carriedPayerIds.includes('p1'));
  });

  it('migrates v1 stores losslessly and preserves unknown payload keys across save/load', () => {
    const dir = mkdtempSync(join(tmpdir(), 'sef-migrate-'));
    try {
      const v1 = {
        schemaVersion: 1,
        settings: { taxYear: 2025 },
        payers: [{
          id: 'p1', legalName: 'Legacy LLC', tin: PAYER_TIN, tinType: 'EIN', address: ADDR, cfsfEnabled: true, clientId: 'client-a',
        }],
        recipients: [{
          id: 'r1', legalName: 'Legacy Payee', tin: RECIPIENT_TIN, tinType: 'SSN', address: ADDR, w9Status: 'verified', backupWithholdingRequired: false,
        }],
        forms: [{
          id: 'legacy-nec',
          taxYear: 2025,
          payerId: 'p1',
          recipientId: 'r1',
          status: 'original',
          isCorrection: false,
          createdAt: '2026-01-15T00:00:00.000Z',
          payload: {
            formType: '1099-NEC',
            nonemployeeCompCents: 350_000,
            federalTaxWithheldCents: 0,
            futureBoxCents: 12_345,
            futureFlag: true,
          },
        }],
        auditLog: [],
      };
      writeFileSync(join(dir, 'store.json'), JSON.stringify(v1), 'utf8');
      const loaded = loadStore(dir, { vaultKey: 'migrate-key-1' });
      assert.equal(loaded.schemaVersion, 2);
      assert.deepEqual(loaded.rollovers, []);
      assert.deepEqual(loaded.attachments, []);
      assert.equal(loaded.forms.length, 1);
      const payload = loaded.forms[0]?.payload as { futureBoxCents?: number; futureFlag?: boolean };
      assert.equal(payload.futureBoxCents, 12_345);
      assert.equal(payload.futureFlag, true);

      saveStore(dir, loaded, { vaultKey: 'migrate-key-1' });
      const reloaded = loadStore(dir, { vaultKey: 'migrate-key-1' });
      const again = reloaded.forms[0]?.payload as { futureBoxCents?: number };
      assert.equal(again.futureBoxCents, 12_345);
      assert.equal(reloaded.forms.length, 1);

      const encryptedV1 = encryptVaultPayload(JSON.stringify(v1), 'migrate-key-2', EFORMS_STORE_AAD);
      writeFileSync(join(dir, 'store.json'), JSON.stringify(encryptedV1), 'utf8');
      const fromVault = loadStore(dir, { vaultKey: 'migrate-key-2' });
      assert.equal(fromVault.schemaVersion, 2);
      assert.equal((fromVault.forms[0]?.payload as { futureFlag?: boolean }).futureFlag, true);

      const migrated = migrateStore(v1);
      assert.equal(migrated.forms[0]?.id, 'legacy-nec');
      assert.throws(() => migrateStore({ schemaVersion: 99 }), EformsError);
      assert.throws(() => migrateStore(null), EformsError);
      assert.throws(() => migrateStore({ schemaVersion: 1, settings: {}, payers: [], recipients: [], forms: 'nope', auditLog: [] }), EformsError);
      assert.throws(() => migrateStore({ schemaVersion: 1, payers: [], recipients: [], forms: [], auditLog: [] }), EformsError);
      assert.equal(storeNeedsMigration(v1), true);
      assert.equal(storeNeedsMigration(loaded), false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('exports a masked client archive, records the attachment, and verifies SHA-256', () => {
    const dir = mkdtempSync(join(tmpdir(), 'sef-archive-'));
    try {
      const store = seedClientStore(2025);
      recordForm(store, {
        id: 'w2-2025-r1',
        taxYear: 2025,
        payerId: 'p1',
        recipientId: 'r1',
        payload: {
          formType: 'W-2',
          wagesTipsOtherCents: 5_000_000,
          federalIncomeTaxWithheldCents: 500_000,
          socialSecurityWagesCents: 5_000_000,
          socialSecurityTaxWithheldCents: 310_000,
          medicareWagesCents: 5_000_000,
          medicareTaxWithheldCents: 72_500,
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
      rolloverClientYear(store, { clientId: 'client-a', fromYear: 2025, toYear: 2026 });
      const outDir = join(dir, 'binder');
      const exported = exportClientEformsArchive(store, { clientId: 'client-a', outDir });
      const raw = readFileSync(exported.outPath, 'utf8');
      assert.ok(raw.includes('sovereign.eforms.client-archive.v1'));
      assert.ok(raw.includes('**-***5678'));
      assert.ok(raw.includes('***-**-6789'));
      const parsedSafe = JSON.parse(raw) as { payers: { tin: string }[]; recipients: { tin: string }[]; sha256: string };
      assert.equal(parsedSafe.payers[0]?.tin, '**-***5678');
      assert.equal(parsedSafe.recipients[0]?.tin, '***-**-6789');
      assert.ok(!raw.replaceAll(parsedSafe.sha256, '').includes(PAYER_TIN));
      assert.ok(!raw.replaceAll(parsedSafe.sha256, '').includes(RECIPIENT_TIN));
      assert.ok(!raw.includes('81-2345678'));
      assert.ok(!raw.includes('123-45-6789'));
      assert.equal(hashClientArchiveFile(raw), exported.sha256);
      assert.equal(createHash('sha256').update(raw).digest('hex'), exported.attachment.sha256);
      assert.equal(store.attachments.length, 1);
      assert.equal(store.attachments[0]?.kind, 'client-archive');
      const parsed = JSON.parse(raw) as { years: { form1096: { formCount: number }; w3: { w2Count: number }[] }[]; sha256: string };
      assert.equal(parsed.years[0]?.form1096.formCount, 1);
      assert.equal(parsed.years[0]?.w3[0]?.w2Count, 1);
      assert.equal(buildClientW3Summaries(store, ['p1'], 2025)[0]?.w2Count, 1);
      assert.equal(typeof parsed.sha256, 'string');
      assert.throws(() => exportClientEformsArchive(store, { clientId: '../bad', outDir }), EformsError);
      assert.throws(
        () => exportClientEformsArchive(store, { clientId: 'missing-client', outDir }),
        (err: unknown) => err instanceof EformsError && err.code === 'NOT_FOUND',
      );
      const yearExport = exportClientEformsArchive(store, { clientId: 'client-a', taxYear: 2025, outDir: join(dir, 'year-binder') });
      assert.equal(yearExport.attachment.taxYear, 2025);
      assert.ok(clientArchivePath(join(dir, 'year-binder')).endsWith('client-archive.json'));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('propagates clientId through suite bridges and CLI --client / rollover / archive commands', async () => {
    const store = createEmptyStore(2026);
    upsertPayer(store, {
      id: 'p1', legalName: 'Bridge LLC', tin: '81-2345678', address: ADDR, irisTcc: 'A1B2C', clientId: 'client-z',
    });
    importAccountingApVendors(store, 'p1', 2026, [{
      vendorId: 'v1', legalName: 'Vendor One', tin: '123-45-6789', tinType: 'SSN', address: ADDR, w9Status: 'verified',
      nonemployeeCompCents: 250_000, federalTaxWithheldCents: 0, clientId: 'client-z',
    }]);
    importPayrollW2Summaries(store, 'p1', 2026, [{
      employeeId: 'e1', legalName: 'Emp One', ssn: '234-56-7890', address: ADDR,
      wagesTipsOtherCents: 1_000_000, federalIncomeTaxWithheldCents: 100_000,
      socialSecurityWagesCents: 1_000_000, socialSecurityTaxWithheldCents: 62_000,
      medicareWagesCents: 1_000_000, medicareTaxWithheldCents: 14_500, clientId: 'client-z',
    }]);
    assert.equal(store.forms.every((f) => f.clientId === 'client-z'), true);
    const mixed = [
      { id: 'm1', taxYear: 2026 as const, payerId: 'p1', recipientId: 'v1', status: 'original' as const, isCorrection: false, createdAt: '2026-01-01T00:00:00.000Z', payload: { formType: '1099-MISC' as const, rentsCents: 1, royaltiesCents: 2, otherIncomeCents: 3, medicalHealthCents: 4, grossAttorneyCents: 5, federalTaxWithheldCents: 6 } },
      { id: 'm2', taxYear: 2026 as const, payerId: 'p1', recipientId: 'v1', status: 'original' as const, isCorrection: false, createdAt: '2026-01-01T00:00:00.000Z', payload: { formType: '1099-INT' as const, interestIncomeCents: 10, earlyWithdrawalPenaltyCents: 0, federalTaxWithheldCents: 1, taxExemptInterestCents: 0 } },
      { id: 'm3', taxYear: 2026 as const, payerId: 'p1', recipientId: 'v1', status: 'original' as const, isCorrection: false, createdAt: '2026-01-01T00:00:00.000Z', payload: { formType: '1099-DIV' as const, ordinaryDividendsCents: 20, qualifiedDividendsCents: 0, totalCapitalGainCents: 0, federalTaxWithheldCents: 0 } },
      { id: 'm4', taxYear: 2026 as const, payerId: 'p1', recipientId: 'v1', status: 'original' as const, isCorrection: false, createdAt: '2026-01-01T00:00:00.000Z', payload: { formType: '1099-R' as const, grossDistributionCents: 30, taxableAmountCents: 30, federalTaxWithheldCents: 0, distributionCode: '7', iraSepSimple: false } },
      { id: 'm5', taxYear: 2026 as const, payerId: 'p1', recipientId: 'v1', status: 'original' as const, isCorrection: false, createdAt: '2026-01-01T00:00:00.000Z', payload: { formType: '1099-K' as const, grossAmountCents: 40, cardNotPresentCents: 0, transactionCount: 1, federalTaxWithheldCents: 0 } },
      { id: 'm6', taxYear: 2026 as const, payerId: 'p1', recipientId: 'v1', status: 'original' as const, isCorrection: false, createdAt: '2026-01-01T00:00:00.000Z', payload: { formType: '1098' as const, mortgageInterestCents: 50, outstandingPrincipalCents: 0, mortgageInsuranceCents: 0, pointsPaidCents: 0, propertyTaxCents: 0 } },
      { id: 'm7', taxYear: 2026 as const, payerId: 'p1', recipientId: 'v1', status: 'void' as const, isCorrection: false, createdAt: '2026-01-01T00:00:00.000Z', payload: { formType: '1099-NEC' as const, nonemployeeCompCents: 99, federalTaxWithheldCents: 0 } },
    ];
    const totals = buildClient1096Totals(2026, mixed);
    assert.equal(totals.formCount, 6);
    assert.equal(totals.amountReportedCents, 15 + 10 + 20 + 30 + 40 + 50);
    assert.equal(totals.federalIncomeTaxWithheldCents, 7);
    bindPayerClient(store, 'p1', 'client-z');
    assert.throws(() => bindPayerClient(store, 'p1', 'other'), EformsError);

    const dir = mkdtempSync(join(tmpdir(), 'sef-cli-client-'));
    try {
      const run = async (args: string[]) => {
        const out: string[] = [];
        const err: string[] = [];
        const code = await runCli([...args, '--data-dir', dir], (s) => out.push(s), (s) => err.push(s));
        return { code, stdout: out.join(''), stderr: err.join('') };
      };
      assert.equal((await run(['init', '--year', '2025'])).code, 0);
      const payer = await run(['payer', '--id', 'p1', '--name', 'CLI LLC', '--ein', '81-2345678', '--street', '100 Main St', '--city', 'Lake Charles', '--state', 'LA', '--zip', '70601', '--tcc', 'A1B2C', '--client', 'client-cli']);
      assert.equal(payer.code, 0);
      assert.ok(payer.stdout.includes('client-cli'));
      const csvPath = join(dir, 'batch.csv');
      writeFileSync(csvPath, [
        'recipient_id,legal_name,tin,tin_type,street,city,state,zip,w9_status,form_id,form_type,amount,wages,fed_tax,ss_wages,ss_tax,medicare_wages,medicare_tax,state_code,state_tax',
        'r1,Jane Contractor,123-45-6789,SSN,200 Oak Ave,Lake Charles,LA,70601,verified,nec-1,1099-NEC,3500.00,0,0,0,0,0,0,LA,0',
      ].join('\n'));
      const imported = await run(['import-csv', '--payer', 'p1', '--file', csvPath, '--year', '2025', '--client', 'client-cli']);
      assert.equal(imported.code, 0);
      const rolled = await run(['rollover', '--from-year', '2025', '--to-year', '2026', '--client', 'client-cli']);
      assert.equal(rolled.code, 0);
      const rolledJson = JSON.parse(rolled.stdout) as { alreadyRolledOver: boolean };
      assert.equal(rolledJson.alreadyRolledOver, false);
      const rolledAgain = await run(['rollover', '--from-year', '2025', '--to-year', '2026', '--client', 'client-cli']);
      assert.equal((JSON.parse(rolledAgain.stdout) as { alreadyRolledOver: boolean }).alreadyRolledOver, true);
      const archiveDir = join(dir, 'archive');
      const archived = await run(['export-client-archive', '--client', 'client-cli', '--out', archiveDir, '--year', '2025']);
      assert.equal(archived.code, 0);
      const wholeRollover = await run(['rollover', '--from-year', '2025', '--to-year', '2026']);
      assert.equal(wholeRollover.code, 0);
      const archiveOut = JSON.parse(archived.stdout) as { sha256: string; outPath: string };
      const body = readFileSync(archiveOut.outPath, 'utf8');
      assert.equal(hashClientArchiveFile(body), archiveOut.sha256);
      assert.ok(!body.includes('123456789'));
      const loaded = loadStore(join(dir, 'eforms'));
      assert.equal(loaded.forms[0]?.clientId, 'client-cli');
      assert.equal(loaded.attachments.length, 1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
