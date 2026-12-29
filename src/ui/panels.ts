/**
 * Flagship panels for batch form review and X/Y mm printer calibration of recipient copies.
 * TINs are never rendered here; recipient copies keep their own masking rules.
 */
import type { EformsStore } from '../domain/index.ts';
import { escapeHtml } from './brand.ts';
import { renderRecipientImport } from './recipient-import-panel.ts';
import { RECIPIENT_IMPORT_SCRIPT } from './recipient-import-client.ts';
import { renderPreflightList } from './preflight-list.ts';

export { RECIPIENT_IMPORT_SCRIPT, renderPreflightList };

const MAX_FORM_ROWS = 50;
const MAX_OFFSET_MM = 50;

function nameOf(rows: readonly { readonly id: string; readonly legalName: string }[], id: string): string {
  return rows.find((r) => r.id === id)?.legalName ?? id;
}

function formReference(store: EformsStore, id: string): string {
  if (/^form-[0-9a-f-]{36}$/.test(id)) return 'Form ' + String(store.forms.findIndex((f) => f.id === id) + 1);
  return id;
}

function renderFormRows(store: EformsStore): string {
  if (store.forms.length === 0) return '<tr><td colspan="6" class="muted">No forms yet. Choose Import recipients to add recipients and create their tax forms from a spreadsheet.</td></tr>';
  return store.forms
    .slice(0, MAX_FORM_ROWS)
    .map((f) => {
      const copy = `<a href="/api/copy/${encodeURIComponent(f.id)}" target="_blank" rel="noopener">Copy B</a>`;
      const kind = f.isCorrection ? '<span class="pill pill-gold">correction</span>' : '';
      return `<tr><td>${escapeHtml(formReference(store, f.id))}</td><td>${escapeHtml(f.payload.formType)} ${kind}</td><td>${escapeHtml(nameOf(store.payers, f.payerId))}</td><td>${escapeHtml(nameOf(store.recipients, f.recipientId))}</td><td><span class="pill">${escapeHtml(f.status)}</span></td><td>${copy}</td></tr>`;
    })
    .join('');
}

function truncationNote(total: number): string {
  if (total <= MAX_FORM_ROWS) return '';
  return `<p class="hint">Showing the first ${MAX_FORM_ROWS} of ${total} forms; the remaining forms are saved and will still be included when you export.</p>`;
}

/** Render the 1099/1098/W-2 batch review table with per-form recipient copy links. */
export function renderBatchFormsPanel(store: EformsStore): string {
  const counts = new Map<string, number>();
  for (const f of store.forms) counts.set(f.payload.formType, (counts.get(f.payload.formType) ?? 0) + 1);
  const pills = [...counts.entries()].map(([type, n]) => `<span class="pill pill-gold">${escapeHtml(type)} × ${n}</span>`).join('');
  return [
    '<section class="card" id="batch-forms"><h2>Contractor and employee forms (1099-NEC and W-2)</h2>',
    renderRecipientImport(store),
    `<div>${pills}</div>`,
    '<div class="table-wrap"><table><thead><tr><th>Form reference</th><th>Type</th><th>Payer</th><th>Recipient</th><th>Status</th><th>Recipient Copy</th></tr></thead><tbody>',
    renderFormRows(store),
    '</tbody></table></div>',
    truncationNote(store.forms.length),
    '</section>',
  ].join('');
}

/** Render the printer calibration panel; the client script opens the calibrated copy in a new tab. */
export function renderCalibrationPanel(store: EformsStore): string {
  const first = store.forms.find((f) => f.status !== 'void') ?? store.forms[0];
  const formId = first?.id ?? '';
  const options = store.forms
    .slice(0, MAX_FORM_ROWS)
    .map((f) => `<option value="${escapeHtml(f.id)}"${f.id === formId ? ' selected' : ''}>${escapeHtml(formReference(store, f.id))} · ${escapeHtml(f.payload.formType)}</option>`)
    .join('');
  return [
    '<section class="card" id="calibration"><h2>Printer alignment</h2>',
    '<div class="row">',
    `<label>Form<br><select id="cal-form">${options}</select></label>`,
    `<label>Move left or right (mm)<br><input id="cal-x" type="number" step="0.1" min="-${MAX_OFFSET_MM}" max="${MAX_OFFSET_MM}" value="0" /></label>`,
    `<label>Move up or down (mm)<br><input id="cal-y" type="number" step="0.1" min="-${MAX_OFFSET_MM}" max="${MAX_OFFSET_MM}" value="0" /></label>`,
    '<label><button id="cal-open" type="button" class="btn-accent">Open Calibrated Copy</button></label>',
    '</div>',
    '<p class="hint">Positive numbers move the printing right or down, up to 50 millimeters. Recipient tax identification numbers stay masked.</p>',
    '</section>',
  ].join('');
}

/** Browser script for the calibration panel: builds a same-origin /api/copy URL from validated inputs. */
export const CALIBRATION_SCRIPT = `(function () {
  var btn = document.getElementById('cal-open');
  if (!btn) return;
  function mm(id) {
    var el = document.getElementById(id);
    var v = el ? Number(el.value) : 0;
    if (!isFinite(v)) return 0;
    return Math.max(-${MAX_OFFSET_MM}, Math.min(${MAX_OFFSET_MM}, v));
  }
  btn.addEventListener('click', function () {
    var sel = document.getElementById('cal-form');
    var id = sel && sel.value ? sel.value : '';
    if (!id) return;
    var url = '/api/copy/' + encodeURIComponent(id) + '?x=' + encodeURIComponent(String(mm('cal-x'))) + '&y=' + encodeURIComponent(String(mm('cal-y')));
    window.open(url, '_blank', 'noopener');
  });
})();`;
