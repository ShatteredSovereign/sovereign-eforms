import { handleRecipientImport } from './recipient-import-route.ts';
/**
 * Standalone local HTTP server bound strictly to loopback (zero telemetry, zero external calls).
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { EformsError, type VaultKeyOptions } from '../core/index.ts';
import { maskedProfileMessage } from '../import/entity-profile.ts';
import { resolveLicensePublicKey } from '../support/license-public-key.ts';
import { createCsrfToken } from './csrf.ts';
import { assertProfileContentLength, handleEntityProfilePost } from './entity-profile-route.ts';
import { handleLicenseDelete, handleLicensePost, type LicenseRouteContext } from './license-routes.ts';
import { assertLoopbackHost, assertUiPort, isLoopbackHostHeader, loopbackUrl } from './loopback.ts';
import { routeGet, type ServerState } from './server-routes.ts';

/** Options for starting the loopback-only Sovereign eForms server. */
export interface EformsServerOptions extends VaultKeyOptions {
  readonly dataDir: string;
  readonly companyName?: string;
  readonly port?: number;
  readonly host?: string;
  readonly licensePublicKey?: string | null;
}

const HTTP_BAD_REQUEST = 400;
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

function sendError(res: ServerResponse, err: unknown): void {
  const raw = err instanceof EformsError ? err.message : 'Internal error';
  send(res, HTTP_BAD_REQUEST, 'application/json; charset=utf-8', JSON.stringify({ error: maskedProfileMessage(raw) }));
}

function pickVaultOptions(options: VaultKeyOptions): VaultKeyOptions {
  return {
    ...(options.vaultKey !== undefined ? { vaultKey: options.vaultKey } : {}),
    ...(options.keyFilePath !== undefined ? { keyFilePath: options.keyFilePath } : {}),
    ...(options.requireExplicitKey !== undefined ? { requireExplicitKey: options.requireExplicitKey } : {}),
    ...(options.env !== undefined ? { env: options.env } : {}),
  };
}

function handleProfilePost(req: IncomingMessage, res: ServerResponse, state: ServerState): void {
  try {
    assertProfileContentLength(req.headers['content-length']);
  } catch (err) {
    sendError(res, err);
    return;
  }
  void handleEntityProfilePost(req, res, state.dataDir, state.vaultOptions);
}

function licenseCtx(state: ServerState): LicenseRouteContext {
  return {
    csrfToken: state.csrfToken,
    origin: state.origin,
    licensePublicKey: state.licensePublicKey,
    dataDir: state.dataDir,
  };
}

function handleLicenseMutation(req: IncomingMessage, res: ServerResponse, state: ServerState): boolean {
  const path = new URL(req.url ?? '/', 'http://127.0.0.1').pathname;
  if (path !== '/api/license') return false;
  if (req.method === 'POST') {
    void handleLicensePost(req, res, licenseCtx(state));
    return true;
  }
  if (req.method === 'DELETE') {
    void handleLicenseDelete(req, res, licenseCtx(state));
    return true;
  }
  return false;
}

function handleAdditionalMutation(req: IncomingMessage, res: ServerResponse, state: ServerState, path: string): boolean {
  if (req.method === 'POST' && path === '/api/recipients/import') {
    void handleRecipientImport(req, res, state);
    return true;
  }
  return handleLicenseMutation(req, res, state);
}

function handleHttpRequest(req: IncomingMessage, res: ServerResponse, state: ServerState): void {
  if (!isLoopbackHostHeader(req.headers.host)) {
    send(res, HTTP_BAD_REQUEST, 'application/json; charset=utf-8', JSON.stringify({ error: 'Loopback Host header required' }));
    return;
  }
  const path = new URL(req.url ?? '/', 'http://127.0.0.1').pathname;
  if (req.method === 'POST' && path === '/api/entity-profile') {
    handleProfilePost(req, res, state);
    return;
  }
  if (handleAdditionalMutation(req, res, state, path)) return;
  if (req.method !== 'GET') {
    send(res, HTTP_METHOD_NOT_ALLOWED, 'application/json; charset=utf-8', JSON.stringify({ error: 'Method not allowed' }));
    return;
  }
  try {
    routeGet(req, res, state, send);
  } catch (err) {
    sendError(res, err);
  }
}

function resolveUiPublicKey(options: EformsServerOptions): string | null {
  if (options.licensePublicKey !== undefined) return options.licensePublicKey;
  return resolveLicensePublicKey();
}

function boundPort(server: Server): number {
  const addr = server.address();
  return typeof addr === 'object' && addr !== null ? addr.port : 0;
}

function listenLoopback(server: Server, port: number, host: string): Promise<void> {
  return new Promise((resolveListen, rejectListen) => {
    server.once('error', rejectListen);
    server.listen(port, host === '::1' ? '::1' : '127.0.0.1', () => { resolveListen(); });
  });
}

/** Start the loopback-only HTTP server for Sovereign eForms. */
export async function startEformsServer(
  options: EformsServerOptions,
): Promise<{
  readonly server: Server;
  readonly url: string;
  readonly host: string;
  readonly port: number;
  readonly csrfToken: string;
}> {
  const host = assertLoopbackHost(options.host);
  const port = assertUiPort(options.port !== undefined ? String(options.port) : undefined);
  const state: ServerState = {
    dataDir: options.dataDir,
    companyName: options.companyName ?? 'Sovereign eForms',
    vaultOptions: pickVaultOptions(options),
    csrfToken: createCsrfToken(),
    licensePublicKey: resolveUiPublicKey(options),
    origin: '',
  };
  const server = createServer((req, res) => { handleHttpRequest(req, res, state); });
  await listenLoopback(server, port, host);
  server.ref();
  const actualPort = boundPort(server);
  const url = loopbackUrl(host, actualPort);
  state.origin = url;
  return { server, url, host, port: actualPort, csrfToken: state.csrfToken };
}
