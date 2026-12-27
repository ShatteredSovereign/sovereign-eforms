/**
 * Loopback POST/GET handlers for entity-profile import and masked payer pre-fill.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { EformsError, fail, parseJsonSafe, type VaultKeyOptions } from '../core/index.ts';
import { loadStore, maskTin, saveStore } from '../domain/index.ts';
import {
  ENTITY_PROFILE_MAX_BYTES,
  importEntityProfileValue,
  maskedProfileMessage,
} from '../import/entity-profile.ts';

const HTTP_OK = 200;
const HTTP_BAD_REQUEST = 400;

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(body));
}

function rejectOversized(req: IncomingMessage, reject: (err: EformsError) => void): void {
  reject(new EformsError('FS_SECURITY', 'Entity-profile payload exceeds max size'));
  req.destroy();
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > ENTITY_PROFILE_MAX_BYTES) rejectOversized(req, reject);
      else chunks.push(chunk);
    });
    req.on('end', () => { resolve(Buffer.concat(chunks).toString('utf8')); });
    req.on('error', reject);
  });
}

/** GET masked payer fields for UI pre-fill. */
export function handleEntityProfileGet(
  res: ServerResponse,
  dataDir: string,
  vaultOptions: VaultKeyOptions,
): void {
  const store = loadStore(dataDir, vaultOptions);
  const payer = store.payers[0];
  if (payer === undefined) {
    sendJson(res, HTTP_OK, { ok: true, payer: null });
    return;
  }
  sendJson(res, HTTP_OK, {
    ok: true,
    payer: {
      id: payer.id,
      legalName: payer.legalName,
      maskedTin: maskTin(payer.tin, 'EIN'),
      address: payer.address,
      ...(payer.dbaName !== undefined ? { dbaName: payer.dbaName } : {}),
      ...(payer.phone !== undefined ? { phone: payer.phone } : {}),
      ...(payer.email !== undefined ? { email: payer.email } : {}),
    },
  });
}

/** POST an entity-profile JSON document and persist the payer with a masked summary. */
export async function handleEntityProfilePost(
  req: IncomingMessage,
  res: ServerResponse,
  dataDir: string,
  vaultOptions: VaultKeyOptions,
): Promise<void> {
  try {
    const raw = await readBody(req);
    const parsed: unknown = parseJsonSafe(raw.length === 0 ? 'null' : raw);
    const store = loadStore(dataDir, vaultOptions);
    const summary = importEntityProfileValue(store, parsed);
    saveStore(dataDir, store, vaultOptions);
    sendJson(res, HTTP_OK, summary);
  } catch (err) {
    const message = err instanceof Error ? maskedProfileMessage(err.message) : 'Import failed';
    sendJson(res, HTTP_BAD_REQUEST, { error: message });
  }
}

/** Reject oversized declared Content-Length before reading the body. */
export function assertProfileContentLength(header: string | undefined): void {
  if (header === undefined) return;
  const size = Number(header);
  if (!Number.isSafeInteger(size) || size < 0 || size > ENTITY_PROFILE_MAX_BYTES) {
    fail('FS_SECURITY', 'Entity-profile payload exceeds max size');
  }
}
