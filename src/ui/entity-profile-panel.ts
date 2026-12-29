/**
 * Dashboard panel and browser script for importing entity-profile.json.
 * Status text never includes a raw EIN; the server returns a masked TIN only.
 */
import { maskTin, type EformsStore } from '../domain/index.ts';
import { escapeHtml } from './brand.ts';

function currentPayerSummary(store: EformsStore): string {
  const payer = store.payers[0];
  if (payer === undefined) {
    return '<p class="muted">No payer has been added yet. Import your saved business profile, or add the payer when you import recipients.</p>';
  }
  const dba = payer.dbaName !== undefined ? ` · DBA ${escapeHtml(payer.dbaName)}` : '';
  return `<p>Current payer: <strong>${escapeHtml(payer.legalName)}</strong>${dba} · EIN <span class="mono">${escapeHtml(maskTin(payer.tin, 'EIN'))}</span></p>`;
}

/** Render the entity-profile import panel with masked payer status. */
export function renderEntityProfilePanel(store: EformsStore): string {
  return [
    '<section class="card" id="entity-profile"><h2>Business profile</h2>',
    currentPayerSummary(store),
    '<div class="row">',
    '<label>Saved business profile<br><input id="entity-profile-file" type="file" accept="application/json,.json" /></label>',
    '<label><button id="entity-profile-import" type="button" class="btn-accent">Import business profile</button></label>',
    '</div>',
    '<p class="hint" id="entity-profile-status">Only the last four digits of employer identification numbers are shown.</p>',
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
    if (!file) { show('Choose your saved business profile file first.'); return; }
    file.text().then(function (raw) {
      return fetch('/api/entity-profile', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: raw });
    }).then(function (res) { return res.json().then(function (body) { return { ok: res.ok, body: body }; }); })
      .then(function (out) {
        if (!out.ok) { show('The business profile could not be imported. Check that you selected a complete business profile and try again.'); return; }
        show('Imported ' + out.body.legalName + ' (' + out.body.maskedTin + '). Reloading…');
        window.location.reload();
      }).catch(function () { show('The business profile could not be imported. Try again.'); });
  });
})();`;
