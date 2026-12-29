/** Recipient spreadsheet import dialog. */
import type { EformsStore } from '../domain/index.ts';
import { escapeHtml } from './brand.ts';
import { RECIPIENT_COLUMNS } from '../import/recipient-columns.ts';

export const RECIPIENT_TEMPLATE = [...RECIPIENT_COLUMNS.values()].slice(0, 12).join(',') + '\r\n';

function input(name: string, label: string): string {
  return '<label>' + label + '<input name="' + name + '" required autocomplete="off" /></label>';
}

function payerFields(store: EformsStore): string {
  const options = store.payers.map((p) => {
    const active = p.id === store.payers[0]?.id;
    return '<option value="' + escapeHtml(p.id) + '"' + (active ? ' selected' : '') + '>' + escapeHtml(p.legalName) + '</option>';
  }).join('');
  return '<label>Payer or employer<select id="ri-payer">' + options + '<option value="">Add a new payer</option></select></label>';
}

/** Filing years supported by the recipient import form. */
const SUPPORTED_YEARS = [2026, 2025];

function yearField(store: EformsStore): string {
  return '<label>Tax year<select id="ri-year">' + SUPPORTED_YEARS.map((y) =>
    '<option value="' + String(y) + '"' + (store.settings.taxYear === y ? ' selected' : '') + '>' + String(y) + '</option>',
  ).join('') + '</select></label>';
}

const STYLE = [
  '#ri-dialog{box-sizing:border-box;width:min(680px,calc(100vw - 32px));max-height:calc(100vh - 32px);overflow:auto;background:var(--bg-surface);color:var(--ink);border:1px solid var(--border-strong);border-radius:12px;padding:22px;color-scheme:dark}',
  '[data-theme="light"] #ri-dialog{color-scheme:light}',
  '#ri-dialog::backdrop{background:rgba(3,10,22,.72)}',
  '#ri-dialog fieldset{border:1px solid var(--border);border-radius:8px;margin:14px 0;padding:12px}',
  '#ri-dialog [hidden]{display:none!important}',
  '#ri-dialog .ri-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:14px 0}',
  '#ri-dialog label{display:flex;flex-direction:column;gap:5px;font-size:.85rem}',
  '#ri-dialog input:not([type=file]),#ri-dialog select{box-sizing:border-box;width:100%;padding:8px;background:var(--bg-subtle);color:var(--ink);border:1px solid var(--border);border-radius:6px;font:inherit}',
  '#ri-drop{border:1px dashed var(--accent,#d4af37);border-radius:8px;padding:20px;text-align:center;margin:16px 0}',
  '#ri-drop.ri-hot{background:var(--bg-subtle)}',
  '#ri-drop p{margin:0 0 10px}',
  '#ri-file{display:none}',
  '#ri-dialog .ri-actions{display:flex;justify-content:flex-end;gap:10px;margin-top:16px}',
  '.ri-toolbar{margin:12px 0}',
  '#ri-dialog .ri-actions{position:sticky;bottom:-22px;background:var(--bg-surface);padding:12px 0 4px;z-index:1}',
  '@media(max-width:560px){#ri-dialog .ri-grid{grid-template-columns:1fr}}',
].join('');

/** Render the import button and dialog beside the batch of forms. */
export function renderRecipientImport(store: EformsStore): string {
  const none = store.payers.length === 0;
  return [
    '<style>' + STYLE + '</style>',
    '<div class="ri-toolbar"><button type="button" id="ri-open" class="btn-accent">Import recipients</button></div>',
    '<dialog id="ri-dialog" aria-labelledby="ri-title"><form id="ri-form">',
    '<h2 id="ri-title">Import recipients</h2>',
    '<div class="ri-grid">', payerFields(store), yearField(store), '</div>',
    '<fieldset id="ri-new-payer"' + (none ? '' : ' hidden disabled') + '><legend>New payer or employer</legend><div class="ri-grid">',
    input('legalName', 'Business name'), input('ein', 'Employer identification number (EIN)'),
    input('street', 'Street address'), input('city', 'City'), input('state', 'State (two letters)'), input('zip', 'ZIP code'),
    '</div></fieldset>',
    '<div id="ri-drop"><p>Drag a CSV spreadsheet here, or choose one from your computer.</p>',
    '<button type="button" id="ri-choose">Choose file</button>',
    '<input type="file" id="ri-file" accept=".csv,text/csv" aria-label="Choose a recipient spreadsheet" />',
    '<p id="ri-name" style="margin:10px 0 0" aria-live="polite"></p></div>',
    '<p class="hint">Each recipient needs a legal name, tax ID, tax ID type, street, city, state, and ZIP code. Add a contractor payment to create a 1099-NEC, or wages to create a W-2. Leave both blank to add recipients only.</p>',
    '<p><a href="/api/recipients/template" download="Recipient import template.csv">Download blank template</a></p>',
    '<p id="ri-status" role="status" aria-live="polite"></p>',
    '<div class="ri-actions"><button type="button" id="ri-cancel">Cancel</button><button type="submit" id="ri-submit" class="btn-accent" disabled>Import</button></div>',
    '</form></dialog>',
  ].join('');
}
