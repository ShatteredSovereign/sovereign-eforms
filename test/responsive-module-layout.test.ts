import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createEmptyStore } from '../src/index.ts';
import { renderStylesheet } from '../src/ui/styles.ts';
import vm from 'node:vm';
import { renderClientScript } from '../src/ui/client-script.ts';
import { RECIPIENT_IMPORT_SCRIPT } from '../src/ui/recipient-import-client.ts';
import { renderRecipientImport } from '../src/ui/recipient-import-panel.ts';


function rule(css: string, selector: string): string {
  const start = css.includes(selector + '{') ? css.indexOf(selector + '{') : css.indexOf(selector.trim() + ' {');
  assert.notEqual(start, -1, 'Missing CSS rule: ' + selector);
  const end = css.indexOf('}', start);
  return css.slice(start + selector.length + 1, end);
}


describe('module header layout', () => {
  it('keeps the module header in normal flow so scrolling cannot put it over content', () => {
    const css = renderStylesheet();
    const top = rule(css, "header.topbar");
    assert.ok(/position:\s*relative/.test(top));
    assert.ok(!top.includes('sticky'));
  });

  it('hides the tutorial checklist when a step has no checklist item', () => {
    assert.equal(rule(renderStylesheet(), '.tour-check[hidden]'), 'display:none;');
  });

  it('serves a syntactically valid client script', () => {
    assert.doesNotThrow(() => new vm.Script(renderClientScript('layout-test')));
    assert.doesNotThrow(() => new vm.Script(RECIPIENT_IMPORT_SCRIPT));
  });

});

describe('dialog actions stay reachable', () => {
  it('pins import actions outside the scrolling body and keeps two aligned columns', () => {
    const html = renderRecipientImport(createEmptyStore(2026));
    assert.match(html, /#ri-dialog\[open\]\{display:flex;flex-direction:column\}/);
    assert.match(html, /#ri-dialog \.ri-body\{overflow:auto;flex:1 1 auto;min-height:0/);
    assert.match(html, /#ri-dialog \.ri-actions\{[^}]*flex:0 0 auto/);
    assert.match(html, /grid-template-columns:minmax\(0,1fr\) minmax\(0,1fr\)/);
    assert.match(html, /#ri-dialog \.ri-grid\{display:grid;grid-template-columns:minmax\(0,1fr\) minmax\(0,1fr\);column-gap:12px/);
    assert.match(html, /#ri-dialog fieldset\{[^}]*padding:10px 0 12px/);
    assert.match(html, /outline:1px solid var\(--border\)/);
    assert.match(html, /max-height:calc\(100dvh - 48px\)/);
    assert.equal(html.includes('position:sticky'), false);
    assert.equal(html.includes('bottom:-22px'), false);
    const bodyAt = html.indexOf('class="ri-body"');
    const actionsAt = html.indexOf('class="ri-actions"');
    const submitAt = html.indexOf('id="ri-submit"');
    assert.ok(bodyAt > 0 && actionsAt > bodyAt && submitAt > actionsAt);
    assert.ok(html.includes('id="ri-cancel"'));
  });

  it('fits the import dialog to the visible viewport with finite height guards', () => {
    assert.match(RECIPIENT_IMPORT_SCRIPT, /Number\.isFinite\(vv\.height\)/);
    assert.match(RECIPIENT_IMPORT_SCRIPT, /Number\.isFinite\(scr\.availHeight\)/);
    assert.match(RECIPIENT_IMPORT_SCRIPT, /dialog\.style\.maxHeight/);
    assert.match(RECIPIENT_IMPORT_SCRIPT, /visualViewport\.addEventListener\('resize', fitDialog\)/);
  });

  it('keeps Quick Jump and tutorial actions inside the viewport', () => {
    const css = renderStylesheet();
    assert.match(rule(css, '.modal'), /max-height:calc\(100dvh - 24px\)/);
    assert.match(rule(css, '.modal'), /overflow:hidden/);
    assert.match(rule(css, '#cmd-list'), /overflow:auto/);
    assert.match(rule(css, '.tour-card'), /max-height:calc\(100dvh - 40px\)/);
    assert.match(rule(css, '.tour-actions'), /flex:0 0 auto/);
    assert.equal(rule(css, '.tour-card[hidden]'), 'display:none;');
  });

  it('keeps calibration, business-profile, and license fields on shared edges', () => {
    const css = renderStylesheet();
    assert.match(css, /#calibration \.row input,#calibration \.row select\{[^}]*height:34px/);
    assert.match(css, /#calibration \.row>label:last-child button\{[^}]*height:34px/);
    assert.match(rule(css, '#license-key'), /max-width:none/);
  });
});
