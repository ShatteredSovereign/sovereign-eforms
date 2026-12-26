/**
 * Standalone end-to-end smoke test: exercises built CLI (dist/cli/bin.js),
 * sovereign.module.v1 manifest, CSV import, preflight, IRIS XML, SSA EFW2, and loopback Web UI.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EFORMS_MANIFEST, EFW2_RECORD_LENGTH, startEformsServer } from '../dist/index.js';

const dir = mkdtempSync(join(tmpdir(), 'sef-smoke-'));
try {
  assert.equal(EFORMS_MANIFEST.contract, 'sovereign.module.v1');
  assert.equal(EFORMS_MANIFEST.moduleContractTag, 'sovereign.eforms.v1');
  assert.equal(EFORMS_MANIFEST.id, 'eforms');

  const run = (args) => JSON.parse(execFileSync(process.execPath, ['dist/cli/bin.js', ...args, '--data-dir', dir], { encoding: 'utf8' }));
  run(['init', '--year', '2026']);
  run(['payer', '--id', 'p1', '--name', 'Bayou Services LLC', '--ein', '72-1234567', '--street', '100 Ryan St', '--city', 'Lake Charles', '--state', 'LA', '--zip', '70601', '--tcc', 'A1B2C', '--phone', '3375550100', '--client', 'client-smoke']);

  const csvPath = join(dir, 'batch.csv');
  writeFileSync(csvPath, [
    'recipient_id,legal_name,tin,tin_type,street,city,state,zip,w9_status,form_id,form_type,amount,wages,fed_tax,ss_wages,ss_tax,medicare_wages,medicare_tax,state_code,state_tax',
    'r1,Jane Contractor,123-45-6789,SSN,200 Oak Ave,Lake Charles,LA,70601,verified,nec-1,1099-NEC,3500.00,0,0,0,0,0,0,LA,0',
    'e1,John Employee,234-56-7890,SSN,300 Pine St,Lake Charles,LA,70601,verified,w2-1,W-2,0,85000.00,12000.00,85000.00,5270.00,85000.00,1232.50,LA,2550.00',
  ].join('\n'));

  const imp = run(['import-csv', '--payer', 'p1', '--file', csvPath, '--client', 'client-smoke']);
  assert.equal(imp.recipientsImported, 2);
  assert.equal(imp.formsImported, 2);

  const pre = run(['preflight']);
  assert.equal(pre.ok, true);

  const irisOut = join(dir, 'iris.xml');
  const irisRes = run(['export-iris', '--out', irisOut, '--test', 'P']);
  assert.equal(irisRes.manifest.formCount, 1);
  assert.ok(readFileSync(irisOut, 'utf8').includes('<Form1099NECDetail>'));
  assert.ok(readFileSync(`${irisOut}.form1096.json`, 'utf8').includes('sovereign.form1096-summary.v1'));

  const efw2Out = join(dir, 'w2.efw2');
  const efw2Res = run(['export-efw2', '--payer', 'p1', '--out', efw2Out]);
  assert.equal(efw2Res.manifest.employeeCount, 1);
  const efw2Lines = readFileSync(efw2Out, 'utf8').split('\r\n').filter((l) => l.length > 0);
  for (const line of efw2Lines) assert.equal(line.length, EFW2_RECORD_LENGTH);

  const rolled = run(['rollover', '--from-year', '2025', '--to-year', '2026', '--client', 'client-smoke']);
  assert.equal(rolled.alreadyRolledOver, false);
  const archiveDir = join(dir, 'client-binder');
  const archived = run(['export-client-archive', '--client', 'client-smoke', '--out', archiveDir]);
  const binder = readFileSync(archived.outPath, 'utf8');
  assert.ok(binder.includes('sovereign.eforms.client-archive.v1'));
  assert.ok(!binder.includes('721234567'));
  assert.ok(!binder.includes('123456789'));
  const verified = JSON.parse(execFileSync(process.execPath, ['dist/cli/bin.js', 'verify-client-archive', '--file', archived.outPath], { encoding: 'utf8' }));
  assert.equal(verified.ok, true);

  const { server, url } = await startEformsServer({ dataDir: join(dir, 'eforms'), port: 0 });
  try {
    const html = await (await fetch(url)).text();
    assert.ok(html.includes('Sovereign eForms'));
    assert.ok(!html.includes('123456789'));
    const sum = await (await fetch(`${url}/api/summary`)).json();
    assert.equal(sum.auditChainValid, true);
  } finally {
    await new Promise((r) => server.close(r));
  }
  console.log('smoke: PASS (standalone CLI + IRIS XML + 512-byte EFW2 + local Web UI + sovereign.eforms.v1)');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
