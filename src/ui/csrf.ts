/**
 * Same-origin and CSRF checks for local UI license activation.
 */
import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage } from 'node:http';

const TOKEN_BYTES = 32;

/** Creates a hex CSRF token for one UI server process. */
export function createCsrfToken(): string {
  return randomBytes(TOKEN_BYTES).toString('hex');
}

function headerValue(req: IncomingMessage, name: string): string | undefined {
  const raw = req.headers[name];
  return typeof raw === 'string' ? raw : undefined;
}

function originFromUrl(raw: string | undefined): string | undefined {
  if (raw === undefined || raw.length === 0) return undefined;
  try {
    return new URL(raw).origin;
  } catch {
    // intentional-fallback: a malformed Origin/Referer is treated as cross-origin.
    return undefined;
  }
}

function opaqueOrigin(origin: string | undefined): boolean {
  return origin === undefined || origin === 'null';
}

function fetchSite(req: IncomingMessage): string | undefined {
  return headerValue(req, 'sec-fetch-site');
}

function refererMatches(req: IncomingMessage, expectedOrigin: string): boolean {
  return originFromUrl(headerValue(req, 'referer')) === expectedOrigin;
}

function opaqueOriginAllowed(req: IncomingMessage, origin: string | undefined, expectedOrigin: string): boolean {
  const site = fetchSite(req);
  if (site === 'same-origin') return true;
  if (site === 'cross-site' || site === 'same-site') return false;
  const referer = headerValue(req, 'referer');
  if (referer !== undefined) return refererMatches(req, expectedOrigin);
  return origin === undefined;
}

/**
 * True when the request is same-origin with the bound loopback UI.
 * Chrome may send `Origin: null` under `Referrer-Policy: no-referrer`; those
 * requests are accepted when `Sec-Fetch-Site: same-origin` or Referer matches.
 * Missing Origin and Referer remain allowed for same-host non-browser clients.
 */
export function isSameOriginRequest(req: IncomingMessage, expectedOrigin: string): boolean {
  const origin = headerValue(req, 'origin');
  if (!opaqueOrigin(origin)) return origin === expectedOrigin;
  return opaqueOriginAllowed(req, origin, expectedOrigin);
}

/** CSRF token from the dedicated header, or undefined when absent. */
export function csrfFromRequest(req: IncomingMessage): string | undefined {
  return headerValue(req, 'x-sovereign-csrf') ?? headerValue(req, 'x-csrf-token');
}

/** Constant-time comparison of the submitted CSRF token. */
export function csrfTokensMatch(expected: string, submitted: string | undefined): boolean {
  if (submitted === undefined) return false;
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(submitted, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
