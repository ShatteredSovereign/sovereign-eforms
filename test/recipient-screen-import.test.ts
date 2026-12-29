import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'node:test';
import { initStore, loadStore, startEformsServer } from '../src/index.ts';
import { readRecipientRows } from '../src/import/recipient-columns.ts';

const HEADER = 'Legal name,Tax ID,Tax ID type,Street,City,State,ZIP,Contractor payment,Wages\n';
const CONTRACTOR = 'Example Contractor,123-45-6789,SSN,200 Oak Street,Lake Charles,LA,70601,1250.00,\n';
const EMPLOYEE = 'Example Employee,234-56-7890,SSN,300 Pine Street,Lake Charles,LA,70601,,2400.00\n';
const PAYER = { legalName: 'Example Payer', ein: '72-1234567', street: '100 Main Street', city: 'Lake Charles', state: 'LA', zip: '70601' };

it('imports recipient spreadsheets through the screen, preserves data on errors, and requires a session token', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'sef-screen-import-'));
  try {
    initStore(dir, 2026);
    const { server, url } = await startEformsServer({ dataDir: dir, port: 0, host: '127.0.0.1' });
    try {
      const initial = await (await fetch(url)).text();
      assert.ok(initial.includes('Import recipients'));
      assert.ok(!initial.includes('sef import-csv'));
      const token = /<meta name="csrf-token" content="([^"]+)"/.exec(initial)?.[1] ?? '';
      assert.ok(token);
      const post = (body: unknown, csrf = token) => fetch(new URL('/api/recipients/import', url), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-sovereign-csrf': csrf },
        body: JSON.stringify(body),
      });
      const send = (csv: string, extra: Record<string, unknown> = {}) => post({ filename: 'recipients.csv', csv, taxYear: 2026, newPayer: PAYER, ...extra });
      assert.equal((await post({}, '')).status, 403);
      const template = await fetch(new URL('/api/recipients/template', url));
      assert.equal(template.status, 200);
      assert.match(await template.text(), /^Legal name,Tax ID/);

      assert.equal((await send(HEADER + CONTRACTOR, { filename: 'recipients.pdf' })).status, 400);
      assert.equal((await send(HEADER + CONTRACTOR, { taxYear: 1999 })).status, 400);
      assert.equal((await send(HEADER + CONTRACTOR, { newPayer: null })).status, 400);
      assert.equal((await send(HEADER + CONTRACTOR, { payerId: 'unknown' })).status, 400);
      assert.equal((await send(HEADER + CONTRACTOR, { newPayer: { ...PAYER, ein: 'bad' } })).status, 400);
      assert.equal((await send(HEADER + CONTRACTOR, { csv: 4 })).status, 400);
      const malformed = await fetch(new URL('/api/recipients/import', url), {
        method: 'POST', headers: { 'x-sovereign-csrf': token }, body: '{bad',
      });
      assert.equal(malformed.status, 400);
      assert.equal((await post([])).status, 400);

      const invalid = await send(HEADER + CONTRACTOR + 'Missing Tax ID,,SSN,Street,City,LA,70601,10,\n');
      assert.equal(invalid.status, 400);
      assert.match(await invalid.text(), /Spreadsheet row 3.*Nothing was imported/);
      assert.equal(loadStore(dir).recipients.length, 0);
      assert.equal(loadStore(dir).payers.length, 0);

      const withinFile = await send(HEADER + CONTRACTOR + CONTRACTOR);
      assert.equal(withinFile.status, 400);
      assert.equal(loadStore(dir).forms.length, 0);

      const created = await send(HEADER + CONTRACTOR + EMPLOYEE);
      assert.equal(created.status, 200);
      assert.deepEqual(await created.json(), { recipientsImported: 2, formsImported: 2 });
      const saved = loadStore(dir);
      const payerId = saved.payers[0]!.id;
      assert.equal((await send(HEADER + CONTRACTOR, { payerId })).status, 400);

      const recipientOnly = 'Legal name,Tax ID,Street,City,State,ZIP\nThird Recipient,74-1234567,400 Elm Street,Lake Charles,LA,70601\n';
      const third = await send(recipientOnly, { payerId });
      assert.equal(third.status, 200);
      assert.deepEqual(await third.json(), { recipientsImported: 1, formsImported: 0 });

      const reuse = await send(HEADER + CONTRACTOR.replace('1250.00', '1300.00'), { payerId });
      assert.equal(reuse.status, 200);
      assert.equal(loadStore(dir).recipients.length, 3);

      for (const row of [
        CONTRACTOR.replace(',SSN,', ',SNN,'),
        CONTRACTOR.replace('123-45-6789,SSN', '123456789,'),
        EMPLOYEE.replace(',,2400.00', ',10,2400.00'),
        CONTRACTOR.replace('1250.00', '-5'),
        CONTRACTOR.replace(',LA,', ',ZZ,'),
      ]) {
        assert.equal((await send(HEADER + row, { payerId })).status, 400);
      }
      const page = await (await fetch(url)).text();
      assert.ok(page.includes('Example Contractor'));
      assert.ok(page.includes('Third Recipient'));
      assert.ok(page.includes('Form 1'));
      assert.ok(!page.includes('123-45-6789'));
    } finally {
      await new Promise<void>((done) => server.close(() => { done(); }));
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it('reads friendly and existing recipient column names and explains invalid spreadsheets', () => {
  const header = 'Legal name,SSN,Street,City,State,ZIP\n';
  assert.equal(readRecipientRows('\uFEFF' + header + 'A,123-45-6789,Street,City,LA,70601\n')[0]?.get('tin'), '123-45-6789');
  const invalid: readonly (readonly [string, RegExp])[] = [
    ['', /at least one recipient/],
    ['Name,SSN\nA,1\n', /missing these columns/],
    ['Legal name,SSN,TIN,Street,City,State,ZIP\na,b,c,d,e,f,g\n', /appears more than once/],
    ['Unknown,SSN\na,b\n', /Column 1 is not recognized/],
    [header + '"A,b,c,d,e,f\n', /unmatched quotation/],
    [header + 'A,b,c,d,e,f,g\n', /more values/],
    [header + '\u0000', /could not be read/],
  ];
  for (const [csv, pattern] of invalid) assert.throws(() => readRecipientRows(csv), pattern);
});
