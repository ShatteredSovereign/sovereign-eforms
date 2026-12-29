import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Script } from 'node:vm';
import { describe, it } from 'node:test';
import { createEmptyStore, initStore, saveStore, startEformsServer, upsertPayer, type EformsStore, type FilingRecord } from '../src/index.ts';
import { renderClientScript } from '../src/ui/client-script.ts';
import { renderBatchFormsPanel, renderCalibrationPanel } from '../src/ui/panels.ts';
import { renderDashboardHtml } from '../src/ui/render.ts';

function form(id: string, status: FilingRecord['status'] = 'original'): FilingRecord {
  return {
    id,
    taxYear: 2026,
    payerId: 'p1',
    recipientId: 'r1',
    status,
    isCorrection: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    payload: { formType: '1099-NEC', nonemployeeCompCents: 300_000, federalTaxWithheldCents: 0 },
  };
}

function storeWith(count: number): EformsStore {
  const s = createEmptyStore(2026);
  s.payers.push({ id: 'p1', legalName: 'Payer <Co>', tin: '812345678', tinType: 'EIN', address: { street: '1 St', city: 'LC', state: 'LA', zip: '70601' }, irisTcc: 'A1B2C', cfsfEnabled: false });
  s.recipients.push({ id: 'r1', legalName: 'Jane', tin: '123456789', tinType: 'SSN', address: { street: '2 St', city: 'LC', state: 'LA', zip: '70601' }, w9Status: 'verified', backupWithholdingRequired: false });
  for (let i = 0; i < count; i++) s.forms.push(form(`f${i}`, i === 0 ? 'void' : 'original'));
  return s;
}

describe('Flagship eForms UI: light toggle, Ctrl+K, replayable tutorial, batch + calibration panels', () => {
  it('renders the flagship shell with crown, theme toggle, Ctrl+K palette, and Replay Tutorial', () => {
    const html = renderDashboardHtml(storeWith(2), 'Demo <Firm>');
    for (const needle of ['sov-crown', 'data-theme="dark"', 'id="theme-toggle"', 'id="cmd-palette"', 'id="replay-tutorial"', 'Replay Tutorial', 'Ctrl+K', '[data-theme="light"]', 'tabular-nums', "localStorage.getItem('sov-theme')", 'sov-eforms-tutorial', 'id="calibration"', 'id="batch-forms"']) {
      assert.ok(html.includes(needle), `missing ${needle}`);
    }
    assert.ok(html.includes('Demo &lt;Firm&gt;') && html.includes('Payer &lt;Co&gt;'));
    assert.ok(!html.includes('123456789') && !html.includes('123-45-6789'));
  });

  it('renders empty states and selects the first non-void form for calibration', () => {
    const empty = renderDashboardHtml(createEmptyStore(2026), 'Empty');
    assert.ok(empty.includes('No forms yet.') && empty.includes('No recipients loaded yet.'));
    assert.ok(renderCalibrationPanel(createEmptyStore(2026)).includes('<select id="cal-form"></select>'));
    const cal = renderCalibrationPanel(storeWith(3));
    assert.ok(cal.includes('value="f1" selected'));
    const voidOnly = createEmptyStore(2026);
    voidOnly.forms.push(form('v1', 'void'));
    assert.ok(renderCalibrationPanel(voidOnly).includes('value="v1" selected'));
  });

  it('caps the batch table at 50 rows and says so explicitly', () => {
    const html = renderBatchFormsPanel(storeWith(55));
    assert.ok(html.includes('Showing the first 50 of 55 forms'));
    assert.equal(html.split('target="_blank"').length - 1, 50);
    assert.ok(!renderBatchFormsPanel(storeWith(3)).includes('Showing the first'));
  });

  it('rejects unsafe tutorial storage keys and emits syntactically valid scripts', () => {
    assert.throws(() => renderClientScript('Bad Key'), /Invalid tutorial storage key/);
    const html = renderDashboardHtml(storeWith(1));
    const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1] ?? '');
    assert.equal(scripts.length, 7); // includes recipient import, Support Info copy, entity-profile import, and license activation
    for (const js of scripts) assert.doesNotThrow(() => new Script(js));
  });
});

describe('eForms dashboard <title> (no duplicate app name)', () => {
  const payer = (id: string, legalName: string) => ({ id, legalName, tin: '81-2345678', tinType: 'EIN' as const, address: { street: '1 St', city: 'LC', state: 'LA', zip: '70601' }, cfsfEnabled: false });
  const titleOf = (html: string): string => /<title>([^<]*)<\/title>/.exec(html)?.[1] ?? '';

  it('renders <title>Sovereign eForms</title> when no payer is selected', () => {
    assert.equal(titleOf(renderDashboardHtml(createEmptyStore(2026))), 'Sovereign eForms');
    const multi = createEmptyStore(2026);
    multi.payers.push(payer('p1', 'Alpha LLC'), payer('p2', 'Beta LLC'));
    assert.equal(titleOf(renderDashboardHtml(multi)), 'Sovereign eForms');
    assert.equal(titleOf(renderDashboardHtml(multi, 'Sovereign eForms', 'missing')), 'Sovereign eForms');
    assert.equal(titleOf(renderDashboardHtml(multi, 'Sovereign eForms', '__proto__')), 'Sovereign eForms');
    assert.ok(!renderDashboardHtml(multi).includes('Sovereign eForms — Sovereign eForms'));
  });

  it('renders <title><Payer Name> — Sovereign eForms</title> when a payer is selected', () => {
    const single = createEmptyStore(2026);
    single.payers.push(payer('p1', 'Alpha LLC'));
    assert.equal(titleOf(renderDashboardHtml(single)), 'Alpha LLC — Sovereign eForms');
    const multi = createEmptyStore(2026);
    multi.payers.push(payer('p1', 'Alpha LLC'), payer('p2', 'Beta <&> LLC'));
    assert.equal(titleOf(renderDashboardHtml(multi, 'Sovereign eForms', 'p2')), 'Beta &lt;&amp;&gt; LLC — Sovereign eForms');
    assert.equal(titleOf(renderDashboardHtml(multi, 'Sovereign eForms', 'p1')), 'Alpha LLC — Sovereign eForms');
    assert.equal(titleOf(renderDashboardHtml(createEmptyStore(2026), 'Demo Firm')), 'Demo Firm — Sovereign eForms');
  });

  it('serves the corrected title over the loopback UI, honoring ?payerId=', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sef-title-'));
    try {
      const store = initStore(dir, 2026);
      const { server, url } = await startEformsServer({ dataDir: dir, port: 0 });
      try {
        assert.equal(titleOf(await (await fetch(url)).text()), 'Sovereign eForms');
        upsertPayer(store, payer('p1', 'Alpha LLC'));
        saveStore(dir, store);
        assert.equal(titleOf(await (await fetch(url)).text()), 'Alpha LLC — Sovereign eForms');
        upsertPayer(store, payer('p2', 'Beta LLC'));
        saveStore(dir, store);
        assert.equal(titleOf(await (await fetch(url)).text()), 'Sovereign eForms');
        assert.equal(titleOf(await (await fetch(new URL('eforms?payerId=p2', url))).text()), 'Beta LLC — Sovereign eForms');
      } finally {
        await new Promise<void>((done) => server.close(() => { done(); }));
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
