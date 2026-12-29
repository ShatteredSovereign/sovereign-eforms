/**
 * Sovereign eForms Flagship local Web UI dashboard renderer (Dark Obsidian default + Crisp Paper-Light toggle).
 * Displays masked TINs only, W-9 governance status, preflight checks, batch review, calibration, and export links.
 */
import { injectBillingPanel, injectSupportInfoPanel } from './support-info-panel.ts';
import { getSupportInfo } from '../support/support-info.ts';
import {
  maskTin,
  runPreflight,
  verifyAuditChain,
  type EformsStore,
  type PreflightReport,
} from '../domain/index.ts';
import { escapeHtml } from './brand.ts';
import { THEME_BOOT_SCRIPT, renderClientScript } from './client-script.ts';
import { ENTITY_PROFILE_SCRIPT, renderEntityProfilePanel } from './entity-profile-panel.ts';
import { LICENSE_CLIENT_SCRIPT, renderLicensePanelHtml, type DashboardLicenseView } from './license-panel.ts';
import { RECIPIENT_IMPORT_SCRIPT } from './recipient-import-client.ts';
import { CALIBRATION_SCRIPT, renderBatchFormsPanel, renderCalibrationPanel } from './panels.ts';
import { TUTORIAL_STORAGE_KEY, renderOverlays, renderTopbar } from './shell-chrome.ts';
import { renderStylesheet } from './styles.ts';

const APP_TITLE = 'Sovereign eForms';

/**
 * Resolves the payer name shown in the page title: an explicit `?payerId=` selection when it
 * matches a stored payer, otherwise the single stored payer, otherwise none (FM-026 safe lookup).
 */
export function resolveSelectedPayerName(store: EformsStore, selectedPayerId?: string): string | undefined {
  if (selectedPayerId !== undefined) {
    return store.payers.find((p) => p.id === selectedPayerId)?.legalName;
  }
  return store.payers.length === 1 ? store.payers[0]?.legalName : undefined;
}

/** Builds `<title>` text: `Sovereign eForms`, or `<Payer or Company> — Sovereign eForms` when one is selected. */
export function dashboardTitle(store: EformsStore, companyName: string, selectedPayerId?: string): string {
  const payerName = resolveSelectedPayerName(store, selectedPayerId);
  const label = payerName ?? (companyName.trim() === APP_TITLE ? undefined : companyName);
  if (label === undefined || label.trim().length === 0) return APP_TITLE;
  return `${label} — ${APP_TITLE}`;
}

function renderRecipientRows(store: EformsStore): string {
  if (store.recipients.length === 0) {
    return '<tr><td colspan="5" class="muted">No recipients loaded yet.</td></tr>';
  }
  return store.recipients
    .map((r, index) => {
      const masked = maskTin(r.tin, r.tinType);
      const bwh = r.backupWithholdingRequired ? '<span class="warn">24% backup withholding</span>' : '<span class="ok">Clear</span>';
      return `<tr><td>${escapeHtml(/^recipient-[0-9a-f-]{36}$/.test(r.id) ? String(index + 1) : r.id)}</td><td>${escapeHtml(r.legalName)}</td><td class="mono">${escapeHtml(masked)}</td><td>${escapeHtml(r.w9Status)}</td><td>${bwh}</td></tr>`;
    })
    .join('');
}

function displayNames(store: EformsStore): ReadonlyMap<string, string> {
  const names = new Map<string, string>();
  for (const person of [...store.payers, ...store.recipients]) names.set(person.id, person.legalName);
  store.forms.forEach((form, i) => {
    const recipient = names.get(form.recipientId);
    names.set(form.id, recipient ? form.payload.formType + ' for ' + recipient : 'Form ' + String(i + 1));
  });
  return names;
}

const FILING_MESSAGES: readonly (readonly [RegExp, string])[] = [
  [/Valid 5-character IRS TCC is required for 1099\/1098 transmission/i, 'A five-character IRS transmitter code is required before sending 1099 or 1098 forms to the IRS.'],
  [/IRS SMEF027:.*$/i, 'Test filing credentials cannot be used for official filings. Use your official IRS transmitter code.'],
];

function friendlyFilingMessage(message: string, names: ReadonlyMap<string, string>): string {
  for (const [pattern, replacement] of FILING_MESSAGES) {
    if (pattern.test(message)) return replacement;
  }
  let out = message;
  for (const [id, name] of names) {
    if (/^(?:payer|recipient|form)-[0-9a-f-]{36}$/.test(id)) out = out.split(id).join(name);
  }
  return out.replace(/All preflight checks passed/gi, 'All filing checks passed');
}

function renderPreflightList(report: PreflightReport, store: EformsStore): string {
  const issues = [...report.blockers, ...report.warnings];
  if (issues.length === 0) {
    return '<p class="ok">All filing checks passed. Ready to export your tax forms.</p>';
  }
  const names = displayNames(store);
  return '<ul>' + issues.map((i) => {
    const message = i.code === 'NO_ACTIVE_FORMS'
      ? i.message.replace(/iris/gi, '1099').replace(/efw2/gi, 'W-2')
      : friendlyFilingMessage(i.message, names);
    const label = i.entityId && i.entityId !== 'batch' ? (names.get(i.entityId) ?? i.entityId) : '';
    const subject = label ? escapeHtml(label) + ': ' : '';
    return '<li class="' + (i.severity === 'blocker' ? 'err' : 'warn') + '">' + subject + escapeHtml(message) + '</li>';
  }).join('') + '</ul>';
}

function renderCards(store: EformsStore): string {
  const auditValid = verifyAuditChain(store);
  const activeCount = store.forms.filter((f) => f.status !== 'void').length;
  return [
    '<div class="grid" id="overview">',
    `<div class="card"><div class="kpi-label">Payers</div><div class="kpi-val">${store.payers.length}</div></div>`,
    `<div class="card"><div class="kpi-label">Recipients</div><div class="kpi-val">${store.recipients.length}</div></div>`,
    `<div class="card"><div class="kpi-label">Active Forms</div><div class="kpi-val">${activeCount}</div></div>`,
    `<div class="card" title="Shows whether the recorded history of changes is intact or has been altered."><div class="kpi-label" tabindex="0" title="Shows whether the recorded history of changes is intact or has been altered." aria-label="Change history (tamper-evident): Shows whether the recorded history of changes is intact or has been altered.">Change history (tamper-evident)</div><div class="kpi-val ${auditValid ? 'ok' : 'err'}">${auditValid ? 'VERIFIED' : 'BROKEN'}</div></div>`,
    '</div>',
  ].join('');
}

function renderExports(store: EformsStore): string {
  const firstPayerId = store.payers[0]?.id ?? '';
  return `<div class="actions" id="exports" style="margin-bottom:18px"><a class="btn" href="#preflight-iris">Check forms before filing</a><a class="btn" href="/api/export/iris">Export 1099s for the IRS</a><a class="btn" href="/api/export/efw2?payerId=${encodeURIComponent(firstPayerId)}">Export W-2s for Social Security</a></div>`;
}

/** Render the Flagship Sovereign eForms dashboard HTML. */
export function renderDashboardHtml(
  store: EformsStore,
  companyName = 'Sovereign eForms',
  selectedPayerId?: string,
  licenseView?: DashboardLicenseView,
): string {
  const taxYear = store.settings.taxYear;
  const irisReport = runPreflight(store, taxYear, 'iris');
  const efw2Report = runPreflight(store, taxYear, 'efw2');
  const html = [
    '<!doctype html><html lang="en" data-theme="dark"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<meta name="csrf-token" content="${escapeHtml(licenseView?.csrf ?? '')}">`,
    `<script>${THEME_BOOT_SCRIPT}</script>`,
    `<title>${escapeHtml(dashboardTitle(store, companyName, selectedPayerId))}</title><style>${renderStylesheet()}</style></head><body>`,
    renderTopbar(`${companyName} · Tax Year ${taxYear} · Works privately offline`),
    '<main>',
    renderCards(store),
    renderLicensePanelHtml(licenseView),
    renderEntityProfilePanel(store),
    renderExports(store),
    renderBatchFormsPanel(store),
    `<section class="card" id="preflight-iris"><h2>IRS 1099/1098 filing checks</h2>${renderPreflightList(irisReport, store)}</section>`,
    `<section class="card" id="preflight-efw2"><h2>Social Security W-2/W-3 filing checks</h2>${renderPreflightList(efw2Report, store)}</section>`,
    `<section class="card" id="w9-governance"><h2>Recipient W-9 and tax ID review</h2><div class="table-wrap"><table><thead><tr><th>ID</th><th>Legal Name</th><th>Tax ID</th><th>W-9 Status</th><th>Backup withholding</th></tr></thead><tbody>${renderRecipientRows(store)}</tbody></table></div></section>`,
    renderCalibrationPanel(store),
    '</main>',
    renderOverlays(),
    `<script>${renderClientScript(TUTORIAL_STORAGE_KEY)}</script><script>${CALIBRATION_SCRIPT}</script><script>${ENTITY_PROFILE_SCRIPT}</script><script>${LICENSE_CLIENT_SCRIPT}</script><script>${RECIPIENT_IMPORT_SCRIPT}</script></body></html>`,
  ].join('');
  return injectBillingPanel(injectSupportInfoPanel(html, getSupportInfo({ taxPackVersion: '2026.1' })), 'eforms');
}
