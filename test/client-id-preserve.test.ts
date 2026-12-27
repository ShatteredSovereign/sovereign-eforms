/**
 * Client-bound payer updates preserve clientId when --client is omitted
 * and still fail closed on an explicit cross-client reassignment.
 */
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { runCli } from '../src/cli/main.ts';
import { EformsError } from '../src/core/index.ts';
import { createEmptyStore, loadStore, upsertPayer, upsertRecipient } from '../src/domain/index.ts';
import { resolveModuleDataDir } from '../src/module-contract/index.ts';

const ADDR = { street: '100 Main St', city: 'Lake Charles', state: 'LA', zip: '70601' };

async function capture(argv: readonly string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  const out: string[] = [];
  const err: string[] = [];
  const code = await runCli(argv, (s) => out.push(s), (s) => err.push(s));
  return { code, stdout: out.join(''), stderr: err.join('') };
}

describe('clientId preservation on party updates', () => {
  it('updates a client-bound payer through the CLI without --client and keeps clientId', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sef-client-keep-'));
    try {
      assert.equal((await capture(['init', '--data-dir', dir, '--year', '2026'])).code, 0);
      const created = await capture([
        'payer', '--data-dir', dir, '--id', 'p1', '--name', 'CLI LLC', '--ein', '81-2345678',
        '--street', '100 Main St', '--city', 'Lake Charles', '--state', 'LA', '--zip', '70601',
        '--tcc', 'A1B2C', '--client', 'client-keep',
      ]);
      assert.equal(created.code, 0, created.stderr);
      const updated = await capture([
        'payer', '--data-dir', dir, '--id', 'p1', '--name', 'CLI LLC Updated', '--ein', '81-2345678',
        '--street', '100 Main St', '--city', 'Lake Charles', '--state', 'LA', '--zip', '70601',
        '--tcc', 'A1B2C',
      ]);
      assert.equal(updated.code, 0, updated.stderr);
      const loaded = loadStore(resolveModuleDataDir(dir));
      assert.equal(loaded.payers[0]?.legalName, 'CLI LLC Updated');
      assert.equal(loaded.payers[0]?.clientId, 'client-keep');
      const hijack = await capture([
        'payer', '--data-dir', dir, '--id', 'p1', '--name', 'Hijack LLC', '--ein', '81-2345678',
        '--street', '100 Main St', '--city', 'Lake Charles', '--state', 'LA', '--zip', '70601',
        '--tcc', 'A1B2C', '--client', 'other-client',
      ]);
      assert.equal(hijack.code, 1);
      assert.equal(loadStore(resolveModuleDataDir(dir)).payers[0]?.clientId, 'client-keep');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('preserves omitted clientId on domain upserts and rejects a different clientId', () => {
    const store = createEmptyStore(2026);
    upsertPayer(store, {
      id: 'p1', legalName: 'Bound LLC', tin: '81-2345678', address: ADDR, clientId: 'c1',
    });
    const payer = upsertPayer(store, {
      id: 'p1', legalName: 'Bound LLC Renamed', tin: '81-2345678', address: ADDR,
    });
    assert.equal(payer.clientId, 'c1');
    upsertRecipient(store, {
      id: 'r1', legalName: 'Payee', tin: '123-45-6789', tinType: 'SSN', address: ADDR,
      w9Status: 'verified', clientId: 'c1',
    });
    const recipient = upsertRecipient(store, {
      id: 'r1', legalName: 'Payee Renamed', tin: '123-45-6789', tinType: 'SSN', address: ADDR,
      w9Status: 'verified',
    });
    assert.equal(recipient.clientId, 'c1');
    assert.throws(
      () => upsertPayer(store, {
        id: 'p1', legalName: 'Hijack LLC', tin: '81-2345678', address: ADDR, clientId: 'c2',
      }),
      EformsError,
    );
  });
});
