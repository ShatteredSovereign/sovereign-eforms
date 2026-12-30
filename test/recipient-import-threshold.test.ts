import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'node:test';
import {
  evaluateFormReportability,
  exportIrisXml,
  initStore,
  loadStore,
  runPreflight,
  saveStore,
  startEformsServer,
  upsertPayer,
} from '../src/index.ts';

const HEADER = 'Legal name,Tax ID,Tax ID type,Street,City,State,ZIP,Contractor payment\n';
const PAYER = { legalName: 'Bayou Timber Supply LLC', ein: '72-9876543', street: '104 Ryan St', city: 'Lake Charles', state: 'LA', zip: '70601' };

function row(name: string, tin: string, amount: string): string {
  return `${name},${tin},SSN,200 Oak Street,Lake Charles,LA,70601,${amount}\n`;
}

it('applies the TY2026 $2,000 1099-NEC floor after a screen import', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'sef-import-threshold-'));
  try {
    initStore(dir, 2026);
    const { server, url } = await startEformsServer({ dataDir: dir, port: 0, host: '127.0.0.1' });
    try {
      const token = /<meta name="csrf-token" content="([^"]+)"/.exec(await (await fetch(url)).text())?.[1] ?? '';
      const csv = HEADER
        + row('Below Floor', '123-45-6789', '1999.99')
        + row('At Floor', '234-56-7890', '2000.00')
        + row('Prior Floor', '345-67-8901', '600.00');
      const created = await fetch(new URL('/api/recipients/import', url), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-sovereign-csrf': token },
        body: JSON.stringify({ filename: 'recipients-1099nec-2026.csv', csv, taxYear: 2026, newPayer: PAYER }),
      });
      assert.equal(created.status, 200);
      assert.deepEqual(await created.json(), { recipientsImported: 3, formsImported: 3 });

      const store = loadStore(dir);
      const byName = (name: string) => {
        const recipient = store.recipients.find((r) => r.legalName === name);
        const form = store.forms.find((f) => f.recipientId === recipient?.id);
        assert.ok(recipient && form);
        return evaluateFormReportability(form, recipient, store.settings.necThresholdOverrideCents);
      };
      assert.equal(byName('Below Floor')?.reportable, false);
      assert.equal(byName('Below Floor')?.reason, 'BELOW_THRESHOLD');
      assert.equal(byName('Prior Floor')?.reportable, false);
      assert.equal(byName('At Floor')?.reportable, true);

      const pre = runPreflight(store, 2026, 'iris');
      const belowId = store.forms.find((f) => f.recipientId === store.recipients.find((r) => r.legalName === 'Below Floor')?.id)?.id;
      const atId = store.forms.find((f) => f.recipientId === store.recipients.find((r) => r.legalName === 'At Floor')?.id)?.id;
      assert.ok(pre.warnings.some((w) => w.code === 'BELOW_NEC_THRESHOLD' && w.entityId === belowId));
      assert.equal(pre.warnings.some((w) => w.code === 'BELOW_NEC_THRESHOLD' && w.entityId === atId), false);

      const payer = store.payers[0];
      assert.ok(payer);
      upsertPayer(store, {
        id: payer.id,
        legalName: payer.legalName,
        tin: payer.tin,
        address: payer.address,
        irisTcc: 'A1B2C',
        phone: '3375550100',
      });
      saveStore(dir, store);
      const exported = exportIrisXml(loadStore(dir), 2026, { testCd: 'P' });
      assert.equal(exported.manifest.formCount, 1);
      assert.equal(exported.manifest.skippedNonReportableCount, 2);
      assert.ok(exported.xml.includes('<NonemployeeCompensationAmt>2000.00</NonemployeeCompensationAmt>'));
      assert.ok(!exported.xml.includes('<NonemployeeCompensationAmt>1999.99</NonemployeeCompensationAmt>'));
      assert.ok(!exported.xml.includes('<NonemployeeCompensationAmt>600.00</NonemployeeCompensationAmt>'));
      assert.ok(!exported.xml.includes('123-45-6789'));
    } finally {
      await new Promise<void>((done) => server.close(() => { done(); }));
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it('keeps the TY2025 $600 1099-NEC floor after a screen import', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'sef-import-threshold-2025-'));
  try {
    initStore(dir, 2025);
    const { server, url } = await startEformsServer({ dataDir: dir, port: 0, host: '127.0.0.1' });
    try {
      const token = /<meta name="csrf-token" content="([^"]+)"/.exec(await (await fetch(url)).text())?.[1] ?? '';
      const created = await fetch(new URL('/api/recipients/import', url), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-sovereign-csrf': token },
        body: JSON.stringify({
          filename: 'recipients-1099nec-2025.csv',
          csv: HEADER + row('Prior Floor', '123-45-6789', '600.00') + row('Below Prior', '234-56-7890', '599.99'),
          taxYear: 2025,
          newPayer: PAYER,
        }),
      });
      assert.equal(created.status, 200);
      const store = loadStore(dir);
      const verdict = (name: string) => {
        const recipient = store.recipients.find((r) => r.legalName === name);
        const form = store.forms.find((f) => f.recipientId === recipient?.id);
        return evaluateFormReportability(form!, recipient);
      };
      assert.equal(verdict('Prior Floor')?.reportable, true);
      assert.equal(verdict('Below Prior')?.reportable, false);
    } finally {
      await new Promise<void>((done) => server.close(() => { done(); }));
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
