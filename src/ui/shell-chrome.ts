/**
 * Flagship shell chrome for Sovereign eForms: top bar (crown, Quick Jump, Replay Tutorial, theme toggle),
 * Ctrl+K quick-jump palette, and the replayable interactive tutorial markup.
 */
import { renderSovereignCrownSvg } from './brand.ts';

/** localStorage key recording that the eForms tutorial was finished or skipped. */
export const TUTORIAL_STORAGE_KEY = 'sov-eforms-tutorial';

const TOPBAR_EMBLEM_SIZE = 32;

interface JumpTarget {
  readonly id: string;
  readonly label: string;
  readonly keywords: string;
}

const JUMP_TARGETS: readonly JumpTarget[] = [
  { id: 'overview', label: 'Overview', keywords: 'payers recipients forms audit chain' },
  { id: 'entity-profile', label: 'Entity Profile Setup', keywords: 'entity profile json payer employer ein import' },
  { id: 'exports', label: 'Exports: IRS IRIS XML & SSA EFW2', keywords: 'iris xml efw2 512-byte ssa w-3 download' },
  { id: 'batch-forms', label: '1099-NEC / W-2 Batch Entry', keywords: 'batch forms 1099 nec w-2 1098 correction void csv import' },
  { id: 'preflight-iris', label: 'IRS IRIS 1099/1098 Preflight', keywords: 'preflight blockers warnings iris' },
  { id: 'preflight-efw2', label: 'SSA EFW2 W-2/W-3 Preflight', keywords: 'preflight efw2 w-2 w-3' },
  { id: 'w9-governance', label: 'Recipient W-9 & TIN Governance', keywords: 'w-9 tin backup withholding 3406 masked' },
  { id: 'calibration', label: 'Printer Calibration (X/Y mm)', keywords: 'calibration offset copy b copy 2 print mm' },
];

interface TutorialStep {
  readonly target: string;
  readonly title: string;
  readonly body: string;
  readonly check?: string;
  readonly checkLabel?: string;
}

const TUTORIAL_STEPS: readonly TutorialStep[] = [
  { target: 'overview', title: 'Welcome to Sovereign eForms', body: 'Prepare 1099, 1098, and W-2/W-3 information returns entirely on this machine. The dashboard is served only on 127.0.0.1, sends zero telemetry, and shows masked TINs only.' },
  { target: 'w9-governance', title: 'W-9 / TIN Preflight', body: 'Every recipient carries a W-9 status and a validated EIN, SSN, or ITIN. Missing or invalid TINs and missing W-9s raise the 24% IRC §3406 backup-withholding flag before anything is filed.', check: '#w9-governance', checkLabel: 'Review the W-9 & TIN governance board' },
  { target: 'batch-forms', title: '1099-NEC / W-2 Batch Entry', body: 'Load recipients in bulk with sef import-csv (formula-injection-safe) or the sovereign-accounting / sovereign-payroll JSON bridges, then review each original, corrected, or void form here with its recipient copy.' },
  { target: 'preflight-iris', title: 'Fail-Closed Preflight', body: 'IRIS and EFW2 preflight list blockers and warnings by entity. Exports refuse to produce a filing file while blockers remain, so bad data never reaches the IRS or SSA.' },
  { target: 'exports', title: 'IRIS XML & 512-Byte EFW2 Export', body: 'Export Pub 5718 IRS IRIS A2A XML for 1099/1098 (with CF/SF indicators, a SHA-256 manifest, and a Form 1096 control sheet) or the exact 512-byte SSA EFW2 file for W-2/W-3. The same exports are available from sef export-iris and sef export-efw2.', check: '#exports', checkLabel: 'Look over the export actions' },
  { target: 'calibration', title: 'X/Y mm Printer Calibration', body: 'Recipient Copy B / Copy 2 pages accept X and Y offsets in millimeters (clamped to ±50 mm) so pre-printed stock lines up. Enter offsets and open a calibrated copy to check alignment.', check: '#cal-open', checkLabel: 'Open a calibrated recipient copy' },
  { target: 'overview', title: 'Theme, Quick Jump & Replay', body: 'Switch between Dark Obsidian and Crisp Paper-Light (remembered in this browser) and press Ctrl+K or Cmd+K to jump to any panel. Use Replay Tutorial in the header to run this tour again.', check: '#theme-toggle', checkLabel: 'Click the theme toggle in the header' },
];

function escapeAttr(raw: string): string {
  return raw.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

/** Render the sticky Flagship top bar. */
export function renderTopbar(subtitle: string): string {
  return [
    '<header class="topbar"><div class="brand">',
    renderSovereignCrownSvg(TOPBAR_EMBLEM_SIZE),
    `<div><div>Sovereign eForms</div><div class="brand-sub">${escapeAttr(subtitle)}</div></div></div>`,
    '<div class="actions">',
    '<button id="cmd-open" type="button" aria-haspopup="dialog">Quick Jump <span class="kbd">Ctrl+K</span></button>',
    '<button id="replay-tutorial" type="button">Replay Tutorial</button>',
    '<button id="theme-toggle" type="button" aria-pressed="false">Paper-Light</button>',
    '</div></header>',
  ].join('');
}

function renderPalette(): string {
  const items = JUMP_TARGETS.map((t) => `<button type="button" class="cmd-item" data-target="${t.id}" data-keywords="${escapeAttr(t.keywords)}"><span>${escapeAttr(t.label)}</span><span class="muted mono">#${t.id}</span></button>`).join('');
  return `<div id="cmd-palette" class="modal-backdrop" role="dialog" aria-modal="true" aria-label="Quick Jump"><div class="modal"><input id="cmd-input" type="search" placeholder="Jump to a panel… (↑↓ to move, Enter to jump, Esc to close)" aria-label="Filter panels" autocomplete="off" /><div id="cmd-list">${items}</div></div></div>`;
}

function renderTutorial(): string {
  const steps = TUTORIAL_STEPS.map((s) => {
    const check = s.check !== undefined ? ` data-check="${escapeAttr(s.check)}" data-check-label="${escapeAttr(s.checkLabel ?? 'Try it now')}"` : '';
    return `<li data-target="${s.target}" data-title="${escapeAttr(s.title)}"${check}>${escapeAttr(s.body)}</li>`;
  }).join('');
  return [
    `<ol id="tour-steps" hidden>${steps}</ol>`,
    '<div id="tour-card" class="tour-card" role="dialog" aria-live="polite" aria-label="Onboarding tutorial" hidden>',
    '<div class="tour-progress"><span id="tour-bar"></span></div>',
    '<div class="muted mono" id="tour-step-count"></div>',
    '<h2 id="tour-title"></h2><p id="tour-body"></p>',
    '<div class="tour-check" id="tour-check" hidden><span aria-hidden="true">▸</span><span id="tour-check-label"></span></div>',
    '<div class="tour-actions"><button id="tour-skip" type="button">Skip</button><span class="spacer"></span>',
    '<button id="tour-back" type="button">Back</button><button id="tour-next" type="button" class="btn-accent">Next</button></div>',
    '</div>',
  ].join('');
}

/** Render the quick-jump palette and tutorial markup placed at the end of <body>. */
export function renderOverlays(): string {
  return renderPalette() + renderTutorial();
}
