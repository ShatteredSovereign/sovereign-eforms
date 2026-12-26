/**
 * Dark-obsidian Sovereign eForms local Web UI dashboard renderer.
 * Displays masked TINs only, W-9 governance status, preflight checks, and 1-click export links.
 */
import {
  maskTin,
  runPreflight,
  verifyAuditChain,
  type EformsStore,
  type PreflightReport,
} from '../domain/index.ts';
import { escapeHtml, renderSovereignCrownSvg, SOVEREIGN_PALETTE } from './brand.ts';

const HEADER_CROWN_SIZE = 32;
const DASHBOARD_CSS = [
  `body{background:${SOVEREIGN_PALETTE.obsidianBg};color:${SOVEREIGN_PALETTE.textPrimary};font-family:ui-sans-serif,system-ui,sans-serif;margin:0;padding:24px}`,
  `header{display:flex;align-items:center;gap:12px;border-bottom:1px solid ${SOVEREIGN_PALETTE.deepPurple};padding-bottom:16px;margin-bottom:20px}`,
  `h1{margin:0;font-size:20px;color:${SOVEREIGN_PALETTE.goldBright}}`,
  '.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;margin-bottom:20px}',
  `.card{background:${SOVEREIGN_PALETTE.surface};border:1px solid ${SOVEREIGN_PALETTE.deepPurple};border-radius:8px;padding:14px}`,
  `.card h2{margin:0 0 6px;font-size:13px;color:${SOVEREIGN_PALETTE.textMuted};text-transform:uppercase}`,
  `.val{font-size:22px;font-weight:700;color:${SOVEREIGN_PALETTE.gold}}.actions{display:flex;gap:10px;margin-bottom:20px}`,
  `a.btn{background:${SOVEREIGN_PALETTE.deepPurple};color:${SOVEREIGN_PALETTE.textPrimary};text-decoration:none;padding:8px 14px;border-radius:6px;font-size:13px;border:1px solid ${SOVEREIGN_PALETTE.gold}}`,
  `table{width:100%;border-collapse:collapse;background:${SOVEREIGN_PALETTE.surface};border-radius:8px;overflow:hidden}th,td{padding:10px 12px;border-bottom:1px solid #232334;text-align:left;font-size:13px}`,
  `th{color:${SOVEREIGN_PALETTE.gold}}.mono{font-family:ui-monospace,monospace}.ok{color:${SOVEREIGN_PALETTE.emerald}}.warn{color:${SOVEREIGN_PALETTE.goldBright}}.err{color:#F87171}.muted{color:${SOVEREIGN_PALETTE.textMuted}}`,
].join('');

function renderRecipientRows(store: EformsStore): string {
  if (store.recipients.length === 0) {
    return '<tr><td colspan="5" class="muted">No recipients loaded yet.</td></tr>';
  }
  return store.recipients
    .map((r) => {
      const masked = maskTin(r.tin, r.tinType);
      const bwh = r.backupWithholdingRequired ? '<span class="warn">24% §3406</span>' : '<span class="ok">Clear</span>';
      return `<tr><td>${escapeHtml(r.id)}</td><td>${escapeHtml(r.legalName)}</td><td class="mono">${escapeHtml(masked)}</td><td>${escapeHtml(r.w9Status)}</td><td>${bwh}</td></tr>`;
    })
    .join('');
}

function renderPreflightList(report: PreflightReport): string {
  const issues = [...report.blockers, ...report.warnings];
  if (issues.length === 0) {
    return '<p class="ok">All preflight checks passed. Ready for IRS IRIS XML / SSA EFW2 export.</p>';
  }
  return `<ul>${issues.map((i) => `<li class="${i.severity === 'blocker' ? 'err' : 'warn'}">[${escapeHtml(i.code)}] ${escapeHtml(i.entityId)}: ${escapeHtml(i.message)}</li>`).join('')}</ul>`;
}

/** Render the dark-obsidian Sovereign eForms dashboard HTML. */
export function renderDashboardHtml(store: EformsStore, companyName = 'Sovereign eForms'): string {
  const taxYear = store.settings.taxYear;
  const irisReport = runPreflight(store, taxYear, 'iris');
  const efw2Report = runPreflight(store, taxYear, 'efw2');
  const auditValid = verifyAuditChain(store);
  const firstPayerId = store.payers[0]?.id ?? '';
  const activeCount = store.forms.filter((f) => f.status !== 'void').length;
  return [
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Sovereign eForms — ${escapeHtml(companyName)}</title><style>${DASHBOARD_CSS}</style></head><body>`,
    `<header>${renderSovereignCrownSvg(HEADER_CROWN_SIZE)}<div><h1>Sovereign eForms</h1><div class="muted">${escapeHtml(companyName)} · Tax Year ${taxYear} · Loopback-Only · Zero Telemetry</div></div></header>`,
    `<div class="cards"><div class="card"><h2>Payers</h2><div class="val">${store.payers.length}</div></div><div class="card"><h2>Recipients</h2><div class="val">${store.recipients.length}</div></div><div class="card"><h2>Active Forms</h2><div class="val">${activeCount}</div></div><div class="card"><h2>Audit Chain</h2><div class="val ${auditValid ? 'ok' : 'err'}">${auditValid ? 'VERIFIED' : 'BROKEN'}</div></div></div>`,
    `<div class="actions"><a class="btn" href="/api/preflight">Run Preflight JSON</a><a class="btn" href="/api/export/iris">Export IRS IRIS XML</a><a class="btn" href="/api/export/efw2?payerId=${encodeURIComponent(firstPayerId)}">Export SSA EFW2</a></div>`,
    `<section class="card" style="margin-bottom:20px"><h2>IRS IRIS 1099/1098 Preflight</h2>${renderPreflightList(irisReport)}</section>`,
    `<section class="card" style="margin-bottom:20px"><h2>SSA EFW2 W-2/W-3 Preflight</h2>${renderPreflightList(efw2Report)}</section>`,
    `<section class="card"><h2>Recipient W-9 &amp; TIN Governance</h2><table><thead><tr><th>ID</th><th>Legal Name</th><th>Masked TIN</th><th>W-9 Status</th><th>§3406 BWH</th></tr></thead><tbody>${renderRecipientRows(store)}</tbody></table></section></body></html>`,
  ].join('');
}
