/**
 * Flagship panels for batch form review and X/Y mm printer calibration of recipient copies.
 * TINs are never rendered here; recipient copies keep their own masking rules.
 */
import type { EformsStore } from '../domain/index.ts';
import { escapeHtml } from './brand.ts';

const MAX_FORM_ROWS = 50;
const MAX_OFFSET_MM = 50;

function nameOf(rows: readonly { readonly id: string; readonly legalName: string }[], id: string): string {
  return rows.find((r) => r.id === id)?.legalName ?? id;
}

function renderFormRows(store: EformsStore): string {
  if (store.forms.length === 0) return '<tr><td colspan="6" class="muted">No forms yet. Import recipients with <span class="mono">sef import-csv</span> or a suite bridge.</td></tr>';
  return store.forms
    .slice(0, MAX_FORM_ROWS)
    .map((f) => {
      const copy = `<a href="/api/copy/${encodeURIComponent(f.id)}" target="_blank" rel="noopener">Copy B</a>`;
      const kind = f.isCorrection ? '<span class="pill pill-gold">correction</span>' : '';
      return `<tr><td class="mono">${escapeHtml(f.id)}</td><td>${escapeHtml(f.payload.formType)} ${kind}</td><td>${escapeHtml(nameOf(store.payers, f.payerId))}</td><td>${escapeHtml(nameOf(store.recipients, f.recipientId))}</td><td><span class="pill">${escapeHtml(f.status)}</span></td><td>${copy}</td></tr>`;
    })
    .join('');
}

function truncationNote(total: number): string {
  if (total <= MAX_FORM_ROWS) return '';
  return `<p class="hint">Showing the first ${MAX_FORM_ROWS} of ${total} forms; use the CLI or JSON summary for the full batch.</p>`;
}

/** Render the 1099/1098/W-2 batch review table with per-form recipient copy links. */
export function renderBatchFormsPanel(store: EformsStore): string {
  const counts = new Map<string, number>();
  for (const f of store.forms) counts.set(f.payload.formType, (counts.get(f.payload.formType) ?? 0) + 1);
  const pills = [...counts.entries()].map(([type, n]) => `<span class="pill pill-gold">${escapeHtml(type)} × ${n}</span>`).join('');
  return [
    '<section class="card" id="batch-forms"><h2>1099-NEC / W-2 Batch Entry &amp; Review</h2>',
    `<div>${pills}</div>`,
    '<div class="table-wrap"><table><thead><tr><th>Form ID</th><th>Type</th><th>Payer</th><th>Recipient</th><th>Status</th><th>Recipient Copy</th></tr></thead><tbody>',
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
    .map((f) => `<option value="${escapeHtml(f.id)}"${f.id === formId ? ' selected' : ''}>${escapeHtml(f.id)} · ${escapeHtml(f.payload.formType)}</option>`)
    .join('');
  return [
    '<section class="card" id="calibration"><h2>Printer Calibration · X/Y mm Offsets</h2>',
    '<div class="row">',
    `<label>Form<br><select id="cal-form">${options}</select></label>`,
    `<label>X offset (mm)<br><input id="cal-x" type="number" step="0.1" min="-${MAX_OFFSET_MM}" max="${MAX_OFFSET_MM}" value="0" /></label>`,
    `<label>Y offset (mm)<br><input id="cal-y" type="number" step="0.1" min="-${MAX_OFFSET_MM}" max="${MAX_OFFSET_MM}" value="0" /></label>`,
    '<label>&nbsp;<br><button id="cal-open" type="button" class="btn-accent">Open Calibrated Copy</button></label>',
    '</div>',
    '<p class="hint">Positive X shifts right, positive Y shifts down. Offsets are clamped to ±50 mm and non-numeric values fall back to 0. Recipient TINs stay masked unless <span class="mono">unmask=1</span> is requested explicitly.</p>',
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
