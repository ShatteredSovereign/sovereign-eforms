import assert from 'node:assert/strict';
import { Script } from 'node:vm';
import { describe, it } from 'node:test';
import { createEmptyStore, type EformsStore, type FilingRecord } from '../src/index.ts';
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
    assert.equal(scripts.length, 4); // includes the Support Info copy handler
    for (const js of scripts) assert.doesNotThrow(() => new Script(js));
  });
});
