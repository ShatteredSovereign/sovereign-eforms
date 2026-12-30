/**
 * Sovereign Flagship CSS: Dark Obsidian default + Crisp Paper-Light toggle, tabular-nums, hairline borders.
 */
import { SOVEREIGN_DARK_TOKENS, SOVEREIGN_LIGHT_TOKENS } from './brand.ts';

function renderThemeVars(): string {
  const d = SOVEREIGN_DARK_TOKENS;
  const l = SOVEREIGN_LIGHT_TOKENS;
  return [
    `:root, [data-theme="dark"] { --bg-canvas: ${d.bgCanvas}; --bg-surface: ${d.bgSurface}; --bg-subtle: ${d.bgSubtle}; --bg-nav: ${d.bgNav}; --border: ${d.border}; --border-strong: ${d.borderStrong}; --ink: ${d.inkPrimary}; --ink-2: ${d.inkSecondary}; --ink-muted: ${d.inkMuted}; --accent: ${d.accent}; --gold: ${d.gold}; --emerald: ${d.emerald}; --emerald-soft: ${d.emeraldSoft}; --danger: ${d.danger}; }`,
    `[data-theme="light"] { --bg-canvas: ${l.bgCanvas}; --bg-surface: ${l.bgSurface}; --bg-subtle: ${l.bgSubtle}; --bg-nav: ${l.bgNav}; --border: ${l.border}; --border-strong: ${l.borderStrong}; --ink: ${l.inkPrimary}; --ink-2: ${l.inkSecondary}; --ink-muted: ${l.inkMuted}; --accent: ${l.accent}; --gold: ${l.gold}; --emerald: ${l.emerald}; --emerald-soft: ${l.emeraldSoft}; --danger: ${l.danger}; }`,
  ].join('\n');
}

const BASE_CSS = [
  '*{box-sizing:border-box;}',
  'body{margin:0;font-family:Inter,system-ui,-apple-system,"Segoe UI",sans-serif;background:var(--bg-canvas);color:var(--ink);font-variant-numeric:tabular-nums;line-height:1.5;}',
  'header.topbar{background:var(--bg-nav);border-bottom:1px solid var(--border-strong);padding:12px 24px;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;position:relative;z-index:20;}',
  '.brand{display:flex;align-items:center;gap:10px;font-weight:700;font-size:1.1rem;}',
  '.brand-sub{color:var(--ink-muted);font-size:.76rem;font-weight:400;}',
  '.actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;}',
  'button{background:var(--bg-surface);color:var(--ink);border:1px solid var(--border);border-radius:6px;padding:6px 12px;font-size:.78rem;cursor:pointer;font-weight:500;font-family:inherit;}',
  'button:hover,button:focus-visible{border-color:var(--accent);outline:none;}',
  '.btn-accent{background:var(--accent);color:var(--bg-canvas);border-color:var(--accent);font-weight:600;}',
  '.kbd{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:.7rem;padding:1px 6px;border:1px solid var(--border-strong);border-radius:4px;color:var(--ink-muted);}',
  '.badge{background:var(--bg-subtle);border:1px solid var(--border-strong);color:var(--gold);padding:4px 10px;border-radius:999px;font-size:.76rem;}',
  'main{max-width:1180px;margin:0 auto;padding:24px 20px 40px;overflow-wrap:anywhere;}',
  '.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:14px;margin-bottom:24px;}',
  '.card,.panel{background:var(--bg-surface);border:1px solid var(--border);border-radius:10px;padding:16px;margin-bottom:18px;}',
  '.kpi-gold{border-color:var(--border-strong);}',
  '.kpi-label{min-height:2.6em;line-height:1.3;color:var(--ink-muted);font-size:.78rem;text-transform:uppercase;letter-spacing:.05em;}',
  '.kpi-val{font-size:1.6rem;font-weight:700;margin:6px 0 4px;font-variant-numeric:tabular-nums;color:var(--gold);}',
  '.kpi-sub{color:var(--ink-2);font-size:.85rem;}',
  'h2{margin:0 0 12px;font-size:.95rem;color:var(--ink);border-left:3px solid var(--accent);padding-left:10px;text-transform:uppercase;letter-spacing:.04em;}',
  'h3{margin:14px 0 8px;font-size:.82rem;color:var(--ink-2);text-transform:uppercase;letter-spacing:.04em;}',
  '.table-wrap{overflow-x:auto;}',
  'table{width:100%;border-collapse:collapse;font-size:.88rem;}',
  'th,td{padding:8px 10px;border-bottom:1px solid var(--border);text-align:left;vertical-align:top;}',
  'th{color:var(--ink-muted);font-weight:600;background:var(--bg-subtle);}',
  '.num{text-align:right;font-variant-numeric:tabular-nums;}',
  '.emerald{color:var(--emerald);font-weight:600;}',
  '.danger{color:var(--danger);font-weight:600;}',
  '.muted{color:var(--ink-muted);}',
  '.mono{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:.78rem;}',
  '.pill{display:inline-block;font-size:.72rem;padding:2px 8px;border-radius:999px;border:1px solid var(--border-strong);color:var(--ink-2);margin:0 4px 2px 0;font-family:ui-monospace,monospace;}',
  '.pill-ok{background:var(--emerald-soft);border-color:var(--emerald);color:var(--emerald);}',
  '.pill-warn{border-color:var(--danger);color:var(--danger);}',
  '.pill-gold{border-color:var(--accent);color:var(--gold);}',
  '.split{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:14px;}',
  '.hint{font-size:.8rem;color:var(--ink-muted);margin:8px 0 0;}',
  'main{max-width:1180px;margin:0 auto;padding:20px 20px 40px;}',
  'a.btn{display:inline-block;background:var(--bg-surface);color:var(--ink);text-decoration:none;padding:6px 12px;border-radius:6px;font-size:.8rem;border:1px solid var(--border-strong);}',
  'a.btn:hover{border-color:var(--accent);} a{color:var(--accent);}',
  '.ok{color:var(--emerald);font-weight:600;} .warn{color:var(--gold);font-weight:600;} .err{color:var(--danger);font-weight:600;}',
  'label{font-size:.78rem;color:var(--ink-muted);flex:1;min-width:140px;}',
  '#entity-profile .row,#calibration .row{display:flex;flex-wrap:wrap;align-items:flex-end;gap:12px;margin:12px 0;}',
  '#entity-profile .row>label,#calibration .row>label{display:flex;flex-direction:column;justify-content:flex-end;gap:4px;flex:1 1 160px;min-width:0;margin:0;}',
  '#entity-profile .row>label br,#calibration .row>label br{display:none;}',
  '#entity-profile .row input,#entity-profile .row select,#calibration .row input,#calibration .row select{width:100%;min-width:0;max-width:100%;height:34px;background:var(--bg-canvas);color:var(--ink);border:1px solid var(--border);border-radius:6px;padding:7px 10px;font-size:.86rem;font-family:inherit;}',
  '#entity-profile .row>label:last-child,#calibration .row>label:last-child{flex:0 0 auto;}',
  '#entity-profile .row>label:last-child button,#calibration .row>label:last-child button{font-size:.78rem;white-space:nowrap;height:34px;}',
  '#license-key{width:100%;max-width:none;background:var(--bg-canvas);color:var(--ink);border:1px solid var(--border);border-radius:6px;padding:9px 11px;font-size:.9rem;font-family:inherit;margin-top:6px;}',
  '.grid .card{margin-bottom:0;}',
].join('\n');

const OVERLAY_CSS = [
  '.modal-backdrop{position:fixed;inset:0;background:rgba(6,6,10,.72);display:none;align-items:flex-start;justify-content:center;padding:12px;padding-top:min(10vh,32px);z-index:50;}',
  '.modal-backdrop.open{display:flex;}',
  '.modal{display:flex;flex-direction:column;background:var(--bg-surface);border:1px solid var(--border-strong);border-radius:10px;padding:16px;width:min(560px,92vw);max-height:calc(100vh - 24px);max-height:calc(100dvh - 24px);overflow:hidden;}',
  '.modal input{width:100%;background:var(--bg-canvas);color:var(--ink);border:1px solid var(--border);border-radius:6px;padding:9px 11px;font-size:.9rem;font-family:inherit;flex:0 0 auto;}',
  '#cmd-list{overflow:auto;min-height:0;flex:1 1 auto;}',
  '.cmd-item{display:flex;justify-content:space-between;width:100%;text-align:left;margin-top:6px;padding:8px 10px;}',
  '.cmd-item.active{border-color:var(--accent);background:var(--bg-subtle);}',
  '.cmd-item[hidden]{display:none;}',
  '.tour-spot{position:relative;outline:2px solid var(--accent);outline-offset:4px;border-radius:10px;box-shadow:0 0 0 9999px rgba(6,6,10,.45);z-index:40;}',
  '.tour-card{position:fixed;right:20px;bottom:20px;display:flex;flex-direction:column;width:min(420px,92vw);max-height:calc(100vh - 40px);max-height:calc(100dvh - 40px);overflow:hidden;background:var(--bg-surface);border:1px solid var(--accent);border-radius:12px;padding:16px 18px;z-index:60;box-shadow:0 12px 40px rgba(0,0,0,.45);}',
  '.tour-card[hidden]{display:none;}',
  '.tour-card h2{border-left:none;padding-left:0;color:var(--accent);margin-bottom:6px;}',
  '.tour-card p{margin:0 0 10px;color:var(--ink-2);font-size:.9rem;overflow:auto;min-height:0;}',
  '.tour-progress{height:4px;background:var(--bg-subtle);border-radius:4px;overflow:hidden;margin-bottom:10px;flex:0 0 auto;}',
  '.tour-progress span{display:block;height:100%;background:var(--accent);}',
  '.tour-actions{display:flex;gap:8px;align-items:center;flex-wrap:wrap;flex:0 0 auto;margin-top:4px;}',
  '.tour-actions .spacer{flex:1;}',
  '.tour-check{display:flex;gap:8px;align-items:flex-start;background:var(--bg-subtle);border:1px dashed var(--border-strong);border-radius:8px;padding:8px 10px;margin:0 0 10px;font-size:.84rem;}',
  '.tour-check[hidden]{display:none;}',
  '.tour-check.done{border-style:solid;border-color:var(--emerald);color:var(--emerald);}',
  '@media (max-height:520px){.tour-card{right:12px;bottom:12px;padding:12px 14px;}.modal-backdrop{padding-top:8px;}}',
  '@media (prefers-reduced-motion:no-preference){html{scroll-behavior:smooth;}}',
].join('\n');

/** Build the complete inline stylesheet for the local Web UI. */
export function renderStylesheet(): string {
  return `${renderThemeVars()}\n${BASE_CSS}\n${OVERLAY_CSS}`;
}
