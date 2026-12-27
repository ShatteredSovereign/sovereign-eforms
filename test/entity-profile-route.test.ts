/**
 * Loopback entity-profile GET/POST handlers: empty payer, masked pre-fill, and fail-closed bodies.
 */
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import {
  EformsError,
  ENTITY_PROFILE_MAX_BYTES,
  initStore,
  startEformsServer,
  upsertPayer,
  loadStore,
  saveStore,
} from '../src/index.ts';
import { assertProfileContentLength } from '../src/ui/entity-profile-route.ts';

const PROFILE = {
  schemaVersion: 'sovereign.entity-profile.v1',
  legalName: 'Route Payer LLC',
  ein: '81-2345678',
  address: { line1: '100 Main', city: 'Lake Charles', state: 'LA', postalCode: '70601' },
  dbaName: 'Route DBA',
  phone: '3375550100',
  email: 'filings@example.com',
};

async function withServer(
  dir: string,
  run: (url: string) => Promise<void>,
): Promise<void> {
  const { server, url } = await startEformsServer({ dataDir: dir, port: 0, host: '127.0.0.1' });
  try {
    await run(url);
  } finally {
    await new Promise<void>((done) => server.close(() => { done(); }));
  }
}

describe('entity-profile loopback routes', () => {
  it('returns a null payer before import and masked fields after import', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sef-profile-route-'));
    try {
      initStore(dir, 2026);
      await withServer(dir, async (url) => {
        const empty = await fetch(`${url}/api/entity-profile`);
        assert.equal(empty.status, 200);
        assert.deepEqual(await empty.json(), { ok: true, payer: null });

        const imported = await fetch(`${url}/api/entity-profile`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(PROFILE),
        });
        assert.equal(imported.status, 200);
        const summary = await imported.json() as { maskedTin: string };
        assert.equal(summary.maskedTin, '**-***5678');

        const filled = await fetch(`${url}/api/entity-profile`);
        const body = await filled.json() as {
          payer: { legalName: string; maskedTin: string; dbaName?: string; phone?: string; email?: string };
        };
        assert.equal(body.payer.legalName, 'Route Payer LLC');
        assert.equal(body.payer.maskedTin, '**-***5678');
        assert.equal(body.payer.dbaName, 'Route DBA');
        assert.equal(body.payer.phone, '3375550100');
        assert.equal(body.payer.email, 'filings@example.com');
        assert.equal(JSON.stringify(body).includes('81-2345678'), false);
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('omits optional payer fields on GET when they were never stored', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sef-profile-route-min-'));
    try {
      initStore(dir, 2026);
      const store = loadStore(dir);
      upsertPayer(store, {
        id: 'p1',
        legalName: 'Bare Payer LLC',
        tin: '81-2345678',
        address: { street: '1 St', city: 'Lake Charles', state: 'LA', zip: '70601' },
      });
      saveStore(dir, store);
      await withServer(dir, async (url) => {
        const res = await fetch(`${url}/api/entity-profile`);
        const body = await res.json() as { payer: Record<string, unknown> };
        assert.equal(body.payer['legalName'], 'Bare Payer LLC');
        assert.equal(body.payer['dbaName'], undefined);
        assert.equal(body.payer['phone'], undefined);
        assert.equal(body.payer['email'], undefined);
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('fails closed on invalid JSON, empty bodies, oversized payloads, and bad Content-Length', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sef-profile-route-bad-'));
    try {
      initStore(dir, 2026);
      await withServer(dir, async (url) => {
        const invalid = await fetch(`${url}/api/entity-profile`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{not-json',
        });
        assert.equal(invalid.status, 400);
        const invalidBody = await invalid.json() as { error: string };
        assert.equal(invalidBody.error.includes('81-2345678'), false);

        const empty = await fetch(`${url}/api/entity-profile`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '',
        });
        assert.equal(empty.status, 400);

        const declared = await fetch(`${url}/api/entity-profile`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: `{"pad":"${'x'.repeat(ENTITY_PROFILE_MAX_BYTES)}"}`,
        });
        assert.equal(declared.status, 400);

        const chunked = await new Promise<number>((resolveStatus, rejectStatus) => {
          const req = request(`${url}/api/entity-profile`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Transfer-Encoding': 'chunked' },
          }, (res) => {
            res.resume();
            resolveStatus(res.statusCode ?? 0);
          });
          req.on('error', rejectStatus);
          req.write(`{"pad":"${'x'.repeat(ENTITY_PROFILE_MAX_BYTES)}"}`);
          req.end();
        });
        assert.equal(chunked, 400);
      });

      assert.doesNotThrow(() => { assertProfileContentLength(undefined); });
      assert.doesNotThrow(() => { assertProfileContentLength('12'); });
      assert.throws(() => { assertProfileContentLength('nope'); }, EformsError);
      assert.throws(() => { assertProfileContentLength('-1'); }, EformsError);
      assert.throws(() => { assertProfileContentLength(String(ENTITY_PROFILE_MAX_BYTES + 1)); }, EformsError);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
