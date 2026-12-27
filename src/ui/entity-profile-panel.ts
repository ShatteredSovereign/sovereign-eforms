/**
 * Dashboard panel and browser script for importing entity-profile.json.
 * Status text never includes a raw EIN; the server returns a masked TIN only.
 */
import { maskTin, type EformsStore } from '../domain/index.ts';
import { escapeHtml } from './brand.ts';

function currentPayerSummary(store: EformsStore): string {
  const payer = store.payers[0];
  if (payer === undefined) {
    return '<p class="muted">No payer loaded yet. Import <span class="mono">entity-profile.json</span> to pre-fill 1099 / W-2 / 1096 / W-3 employer fields.</p>';
  }
  const dba = payer.dbaName !== undefined ? ` · DBA ${escapeHtml(payer.dbaName)}` : '';
  return `<p>Current payer: <strong>${escapeHtml(payer.legalName)}</strong>${dba} · EIN <span class="mono">${escapeHtml(maskTin(payer.tin, 'EIN'))}</span></p>`;
}

/** Render the entity-profile import panel with masked payer status. */
export function renderEntityProfilePanel(store: EformsStore): string {
  return [
    '<section class="card" id="entity-profile"><h2>Effortless Setup · Entity Profile</h2>',
    currentPayerSummary(store),
    '<div class="row">',
    '<label>entity-profile.json<br><input id="entity-profile-file" type="file" accept="application/json,.json" /></label>',
    '<label>&nbsp;<br><button id="entity-profile-import" type="button" class="btn-accent">Import Profile</button></label>',
    '</div>',
    '<p class="hint" id="entity-profile-status">EIN values stay masked as **-***XXXX in every status message.</p>',
    '</section>',
  ].join('');
}

/** Browser script: POST the selected JSON file to the loopback import endpoint. */
export const ENTITY_PROFILE_SCRIPT = `(function () {
  var btn = document.getElementById('entity-profile-import');
  var input = document.getElementById('entity-profile-file');
  var status = document.getElementById('entity-profile-status');
  if (!btn || !input || !status) return;
  function show(text) { status.textContent = text; }
  btn.addEventListener('click', function () {
    var file = input.files && input.files[0];
    if (!file) { show('Choose an entity-profile.json file first.'); return; }
    file.text().then(function (raw) {
      return fetch('/api/entity-profile', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: raw });
    }).then(function (res) { return res.json().then(function (body) { return { ok: res.ok, body: body }; }); })
      .then(function (out) {
        if (!out.ok) { show(String(out.body && out.body.error ? out.body.error : 'Import failed')); return; }
        show('Imported ' + out.body.legalName + ' (' + out.body.maskedTin + '). Reloading…');
        window.location.reload();
      }).catch(function () { show('Import failed'); });
  });
})();`;
