/** Authenticated local endpoint for importing recipient spreadsheets. */
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { assertTaxYear, EformsError, parseJsonSafe } from '../core/index.ts';
import { loadStore, saveStore } from '../domain/index.ts';
import { importRecipientsFromScreen, type ImportPayer, type RecipientImportInput } from '../import/recipient-import.ts';
import { csrfFromRequest, csrfTokensMatch, isSameOriginRequest } from './csrf.ts';
import type { ServerState } from './server-routes.ts';

const SUPPORTED_TAX_YEARS: readonly number[] = [2025, 2026];
const HTTP_OK = 200;
const HTTP_BAD_REQUEST = 400;
const HTTP_FORBIDDEN = 403;
const MAX_BYTES = 2 * 1024 * 1024;
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

function bad(message: string): never {
  throw new EformsError('INVALID_INPUT', message);
}

function textField(o: Obj, key: string): string {
  const v = o[key];
  return typeof v === 'string' ? v : bad('Complete the payer information and choose a spreadsheet.');
}

function payerFrom(o: Obj): ImportPayer {
  if (typeof o['payerId'] === 'string' && o['payerId'] !== '') return { existingId: o['payerId'] };
  const p = o['newPayer'];
  if (!isObj(p)) return bad('Choose an existing payer or add a new one.');
  return {
    create: {
      id: 'payer-' + randomUUID(),
      legalName: textField(p, 'legalName'),
      tin: textField(p, 'ein'),
      address: {
        street: textField(p, 'street'), city: textField(p, 'city'),
        state: textField(p, 'state'), zip: textField(p, 'zip'),
      },
    },
  };
}

function parseInput(raw: string): RecipientImportInput {
  let data: unknown;
  try {
    data = parseJsonSafe(raw);
  } catch {
    return bad('The import could not be read. Choose the spreadsheet again.');
  }
  if (!isObj(data)) return bad('The import could not be read. Choose the spreadsheet again.');
  const filename = textField(data, 'filename');
  if (!/\.csv$/i.test(filename)) return bad('Choose a CSV spreadsheet. In Excel, use Save As and select CSV.');
  const year = data['taxYear'];
  if (!SUPPORTED_TAX_YEARS.includes(Number(year)) || typeof year !== 'number') return bad('Choose tax year 2025 or 2026.');
  const csv = textField(data, 'csv');
  return { csv, payer: payerFrom(data), taxYear: assertTaxYear(year) };
}

class BodyCollector {
  private readonly chunks: Buffer[] = [];
  private size = 0;
  failed = false;

  add(chunk: Buffer): boolean {
    this.size += chunk.length;
    if (this.size > MAX_BYTES) {
      this.failed = true;
      this.chunks.length = 0;
    } else if (!this.failed) this.chunks.push(chunk);
    return !this.failed;
  }

  text(): string {
    return Buffer.concat(this.chunks).toString('utf8');
  }
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const body = new BodyCollector();
    req.on('data', (chunk: Buffer) => {
      if (!body.add(chunk)) reject(new EformsError('INVALID_INPUT', 'This spreadsheet is too large. Split it into files smaller than 2 MB.'));
    });
    req.on('end', () => { if (!body.failed) resolve(body.text()); });
    req.on('error', reject);
  });
}

function respond(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(body));
}

function permitted(req: IncomingMessage, state: ServerState): boolean {
  return isSameOriginRequest(req, state.origin) && csrfTokensMatch(state.csrfToken, csrfFromRequest(req));
}

function persist(state: ServerState, input: RecipientImportInput): unknown {
  const store = loadStore(state.dataDir, state.vaultOptions);
  const summary = importRecipientsFromScreen(store, input);
  try {
    saveStore(state.dataDir, store, state.vaultOptions);
  } catch {
    throw new EformsError('FS_SECURITY', 'The recipients could not be saved. Check your Data Folder and try again.');
  }
  return summary;
}

/** Import recipients only after checking request origin, session token, and size. */
export async function handleRecipientImport(req: IncomingMessage, res: ServerResponse, state: ServerState): Promise<void> {
  try {
    if (!permitted(req, state)) {
      req.resume();
      respond(res, HTTP_FORBIDDEN, { error: 'Your session could not be confirmed. Reopen this module and try again.' });
      return;
    }
    const raw = await readBody(req);
    respond(res, HTTP_OK, persist(state, parseInput(raw)));
  } catch (err) {
    const message = err instanceof EformsError && /^(The |Choose |Column |Spreadsheet row |This |Import up to |Check the |Complete )/.test(err.message)
      ? err.message
      : 'The import could not be completed. Close and reopen this module, then try again.';
    respond(res, HTTP_BAD_REQUEST, { error: message });
  }
}
