/**
 * Standalone local HTTP server bound strictly to 127.0.0.1 (zero telemetry, zero external calls).
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { EformsError, type TaxYear, type VaultKeyOptions } from '../core/index.ts';
import { loadStore, maskTin, runPreflight, verifyAuditChain, type EformsStore } from '../domain/index.ts';
import { EFORMS_MANIFEST } from '../module-contract/index.ts';
import { exportEfw2, exportIrisXml } from '../transmitters/index.ts';
import { renderRecipientCopyHtml } from './recipient-copy.ts';
import { renderDashboardHtml } from './render.ts';

/** Options for starting the loopback-only Sovereign eForms server. */
export interface EformsServerOptions extends VaultKeyOptions {
  readonly dataDir: string;
  readonly companyName?: string;
  readonly port?: number;
}

const HTTP_OK = 200;
const HTTP_BAD_REQUEST = 400;
const HTTP_NOT_FOUND = 404;
const HTTP_METHOD_NOT_ALLOWED = 405;

function send(res: ServerResponse, status: number, contentType: string, body: string): void {
  res.writeHead(status, {
    'Content-Type': contentType,
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Cache-Control': 'no-store',
  });
  res.end(body);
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

function handleCopyRoute(res: ServerResponse, store: EformsStore, formId: string, url: URL): void {
  const form = store.forms.find((f) => f.id === formId);
  const payer = form !== undefined ? store.payers.find((p) => p.id === form.payerId) : undefined;
  const rec = form !== undefined ? store.recipients.find((r) => r.id === form.recipientId) : undefined;
  if (form === undefined || payer === undefined || rec === undefined) {
    send(res, HTTP_NOT_FOUND, 'application/json; charset=utf-8', JSON.stringify({ error: 'Form not found' }));
    return;
  }
  const html = renderRecipientCopyHtml(form, payer, rec, {
    maskRecipientTin: url.searchParams.get('unmask') !== '1',
    offsetXMm: Number(url.searchParams.get('x') ?? '0'),
    offsetYMm: Number(url.searchParams.get('y') ?? '0'),
  });
  send(res, HTTP_OK, 'text/html; charset=utf-8', html);
}

function handleExportRoute(res: ServerResponse, store: EformsStore, path: string, url: URL): void {
  const taxYear: TaxYear = store.settings.taxYear;
  if (path === '/api/export/iris') {
    const out = exportIrisXml(store, taxYear, { testCd: 'P' });
    send(res, HTTP_OK, 'application/xml; charset=utf-8', out.xml);
    return;
  }
  const payerId = url.searchParams.get('payerId') ?? store.payers[0]?.id ?? '';
  const out = exportEfw2(store, payerId, taxYear);
  send(res, HTTP_OK, 'text/plain; charset=utf-8', out.content);
}

function selectedPayerId(url: URL): string | undefined {
  return url.searchParams.get('payerId') ?? undefined;
}

interface RouteCtx {
  readonly res: ServerResponse;
  readonly store: EformsStore;
  readonly companyName: string;
  readonly url: URL;
}

const STATIC_ROUTES: ReadonlyMap<string, (ctx: RouteCtx) => void> = new Map([
  ['/', (c) => { send(c.res, HTTP_OK, 'text/html; charset=utf-8', renderDashboardHtml(c.store, c.companyName, selectedPayerId(c.url))); }],
  ['/eforms', (c) => { send(c.res, HTTP_OK, 'text/html; charset=utf-8', renderDashboardHtml(c.store, c.companyName, selectedPayerId(c.url))); }],
  ['/api/summary', (c) => { send(c.res, HTTP_OK, 'application/json; charset=utf-8', buildMaskedSummary(c.store)); }],
  ['/api/preflight', (c) => { send(c.res, HTTP_OK, 'application/json; charset=utf-8', JSON.stringify(runPreflight(c.store, c.store.settings.taxYear, 'all'))); }],
  ['/api/export/iris', (c) => { handleExportRoute(c.res, c.store, '/api/export/iris', c.url); }],
  ['/api/export/efw2', (c) => { handleExportRoute(c.res, c.store, '/api/export/efw2', c.url); }],
]);

interface ServerState {
  readonly dataDir: string;
  readonly companyName: string;
  readonly vaultOptions: VaultKeyOptions;
}

function pickVaultOptions(options: VaultKeyOptions): VaultKeyOptions {
  return {
    ...(options.vaultKey !== undefined ? { vaultKey: options.vaultKey } : {}),
    ...(options.keyFilePath !== undefined ? { keyFilePath: options.keyFilePath } : {}),
    ...(options.requireExplicitKey !== undefined ? { requireExplicitKey: options.requireExplicitKey } : {}),
    ...(options.env !== undefined ? { env: options.env } : {}),
  };
}

function routeGet(req: IncomingMessage, res: ServerResponse, state: ServerState): void {
  const url = new URL(req.url ?? '/', 'http://127.0.0.1');
  const path = url.pathname;
  if (path === '/api/manifest') {
    send(res, HTTP_OK, 'application/json; charset=utf-8', JSON.stringify(EFORMS_MANIFEST));
    return;
  }
  const store = loadStore(state.dataDir, state.vaultOptions);
  const handler = STATIC_ROUTES.get(path);
  if (handler !== undefined) {
    handler({ res, store, companyName: state.companyName, url });
  } else if (path.startsWith('/api/copy/')) {
    handleCopyRoute(res, store, decodeURIComponent(path.slice('/api/copy/'.length)), url);
  } else {
    send(res, HTTP_NOT_FOUND, 'application/json; charset=utf-8', JSON.stringify({ error: 'Not found' }));
  }
}

function handleHttpRequest(req: IncomingMessage, res: ServerResponse, state: ServerState): void {
  if (req.method !== 'GET') {
    send(res, HTTP_METHOD_NOT_ALLOWED, 'application/json; charset=utf-8', JSON.stringify({ error: 'Method not allowed' }));
    return;
  }
  try {
    routeGet(req, res, state);
  } catch (err) {
    const msg = err instanceof EformsError ? err.message : 'Internal error';
    send(res, HTTP_BAD_REQUEST, 'application/json; charset=utf-8', JSON.stringify({ error: msg }));
  }
}

/** Start the loopback-only 127.0.0.1 HTTP server for Sovereign eForms. */
export async function startEformsServer(
  options: EformsServerOptions,
): Promise<{ readonly server: Server; readonly url: string }> {
  const state: ServerState = {
    dataDir: options.dataDir,
    companyName: options.companyName ?? 'Sovereign eForms',
    vaultOptions: pickVaultOptions(options),
  };
  const server = createServer((req, res) => { handleHttpRequest(req, res, state); });
  await new Promise<void>((resolveListen) => {
    server.listen(options.port ?? 0, '127.0.0.1', () => { resolveListen(); });
  });
  const addr = server.address();
  const boundPort = typeof addr === 'object' && addr !== null ? addr.port : 0;
  return { server, url: `http://127.0.0.1:${boundPort}` };
}
