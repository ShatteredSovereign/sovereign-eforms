/**
 * Loopback GET route helpers for the Sovereign eForms dashboard.
 */
import { RECIPIENT_TEMPLATE } from './recipient-import-panel.ts';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { TaxYear, VaultKeyOptions } from '../core/index.ts';
import { loadStore, maskTin, runPreflight, verifyAuditChain, type EformsStore } from '../domain/index.ts';
import { EFORMS_MANIFEST } from '../module-contract/index.ts';
import { exportEfw2, exportIrisXml } from '../transmitters/index.ts';
import { handleEntityProfileGet } from './entity-profile-route.ts';
import { handleLicenseGet, type LicenseRouteContext } from './license-routes.ts';
import { renderRecipientCopyHtml } from './recipient-copy.ts';
import { renderDashboardHtml } from './render.ts';
import { getActiveLicenseStatus } from '../support/license-store.ts';

const HTTP_OK = 200;
const HTTP_NO_CONTENT = 204;
const HTTP_NOT_FOUND = 404;

/** Shared write helper used by route handlers. */
export type SendFn = (res: ServerResponse, status: number, contentType: string, body: string) => void;

/** Per-request server state for GET routing. */
export interface ServerState {
  readonly dataDir: string;
  readonly companyName: string;
  readonly vaultOptions: VaultKeyOptions;
  readonly csrfToken: string;
  readonly licensePublicKey: string | null;
  origin: string;
}

function licenseCtx(state: ServerState): LicenseRouteContext {
  return {
    csrfToken: state.csrfToken,
    origin: state.origin,
    licensePublicKey: state.licensePublicKey,
    dataDir: state.dataDir,
  };
}

function dashboardHtml(state: ServerState, store: EformsStore, selectedPayerId?: string): string {
  return renderDashboardHtml(store, state.companyName, selectedPayerId, {
    status: getActiveLicenseStatus(state.dataDir, state.licensePublicKey),
    csrf: state.csrfToken,
  });
}

interface RouteCtx {
  readonly res: ServerResponse;
  readonly store: EformsStore;
  readonly companyName: string;
  readonly url: URL;
  readonly state: ServerState;
}

function selectedPayerId(url: URL): string | undefined {
  return url.searchParams.get('payerId') ?? undefined;
}

function buildMaskedSummary(store: EformsStore): string {
  const taxYear = store.settings.taxYear;
  return JSON.stringify({
    manifest: EFORMS_MANIFEST,
    taxYear,
    payers: store.payers.map((p) => ({ id: p.id, legalName: p.legalName, maskedTin: maskTin(p.tin, 'EIN'), cfsfEnabled: p.cfsfEnabled })),
    recipients: store.recipients.map((r) => ({ id: r.id, legalName: r.legalName, maskedTin: maskTin(r.tin, r.tinType), w9Status: r.w9Status, backupWithholdingRequired: r.backupWithholdingRequired })),
    formCount: store.forms.filter((f) => f.status !== 'void').length,
    auditChainValid: verifyAuditChain(store),
    preflightIris: runPreflight(store, taxYear, 'iris'),
    preflightEfw2: runPreflight(store, taxYear, 'efw2'),
  });
}

function handleCopyRoute(send: SendFn, ctx: RouteCtx, formId: string): void {
  const form = ctx.store.forms.find((f) => f.id === formId);
  const payer = form !== undefined ? ctx.store.payers.find((p) => p.id === form.payerId) : undefined;
  const rec = form !== undefined ? ctx.store.recipients.find((r) => r.id === form.recipientId) : undefined;
  if (form === undefined || payer === undefined || rec === undefined) {
    send(ctx.res, HTTP_NOT_FOUND, 'application/json; charset=utf-8', JSON.stringify({ error: 'Form not found' }));
    return;
  }
  const html = renderRecipientCopyHtml(form, payer, rec, {
    maskRecipientTin: ctx.url.searchParams.get('unmask') !== '1',
    offsetXMm: Number(ctx.url.searchParams.get('x') ?? '0'),
    offsetYMm: Number(ctx.url.searchParams.get('y') ?? '0'),
  });
  send(ctx.res, HTTP_OK, 'text/html; charset=utf-8', html);
}

function handleExportRoute(send: SendFn, ctx: RouteCtx, path: string): void {
  const taxYear: TaxYear = ctx.store.settings.taxYear;
  if (path === '/api/export/iris') {
    const out = exportIrisXml(ctx.store, taxYear, { testCd: 'P' });
    send(ctx.res, HTTP_OK, 'application/xml; charset=utf-8', out.xml);
    return;
  }
  const payerId = ctx.url.searchParams.get('payerId') ?? ctx.store.payers[0]?.id ?? '';
  const out = exportEfw2(ctx.store, payerId, taxYear);
  send(ctx.res, HTTP_OK, 'text/plain; charset=utf-8', out.content);
}

function staticRoutes(send: SendFn): ReadonlyMap<string, (ctx: RouteCtx) => void> {
  return new Map([
    ['/', (c) => { send(c.res, HTTP_OK, 'text/html; charset=utf-8', dashboardHtml(c.state, c.store, selectedPayerId(c.url))); }],
    ['/eforms', (c) => { send(c.res, HTTP_OK, 'text/html; charset=utf-8', dashboardHtml(c.state, c.store, selectedPayerId(c.url))); }],
    ['/api/recipients/template', (c) => {
      c.res.setHeader('Content-Disposition', 'attachment; filename="Recipient import template.csv"');
      send(c.res, HTTP_OK, 'text/csv; charset=utf-8', RECIPIENT_TEMPLATE);
    }],
    ['/api/summary', (c) => { send(c.res, HTTP_OK, 'application/json; charset=utf-8', buildMaskedSummary(c.store)); }],
    ['/api/preflight', (c) => { send(c.res, HTTP_OK, 'application/json; charset=utf-8', JSON.stringify(runPreflight(c.store, c.store.settings.taxYear, 'all'))); }],
    ['/api/export/iris', (c) => { handleExportRoute(send, c, '/api/export/iris'); }],
    ['/api/export/efw2', (c) => { handleExportRoute(send, c, '/api/export/efw2'); }],
  ]);
}

function sendMissing(send: SendFn, res: ServerResponse): void {
  send(res, HTTP_NOT_FOUND, 'application/json; charset=utf-8', JSON.stringify({ error: 'Not found' }));
}

/** Route a loopback GET request to dashboard, summary, export, or copy handlers. */
export function routeGet(req: IncomingMessage, res: ServerResponse, state: ServerState, send: SendFn): void {
  const url = new URL(req.url ?? '/', 'http://127.0.0.1');
  const path = url.pathname;
  if (path === '/api/manifest') {
    send(res, HTTP_OK, 'application/json; charset=utf-8', JSON.stringify(EFORMS_MANIFEST));
    return;
  }
  if (path === '/api/entity-profile') {
    handleEntityProfileGet(res, state.dataDir, state.vaultOptions);
    return;
  }
  if (path === '/api/license') {
    handleLicenseGet(res, licenseCtx(state));
    return;
  }
  if (path === '/favicon.ico') {
    send(res, HTTP_NO_CONTENT, 'image/x-icon', '');
    return;
  }
  const store = loadStore(state.dataDir, state.vaultOptions);
  const handler = staticRoutes(send).get(path);
  if (handler !== undefined) {
    handler({ res, store, companyName: state.companyName, url, state });
    return;
  }
  if (path.startsWith('/api/copy/')) {
    handleCopyRoute(send, { res, store, companyName: state.companyName, url, state }, decodeURIComponent(path.slice('/api/copy/'.length)));
    return;
  }
  sendMissing(send, res);
}
