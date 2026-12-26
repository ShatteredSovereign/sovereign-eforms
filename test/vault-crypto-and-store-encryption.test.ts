import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { chmodSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { describe, it } from 'node:test';
import {
  createEmptyStore,
  decryptVaultPayload,
  EFORMS_STORE_AAD,
  EformsError,
  encryptVaultPayload,
  initStore,
  isVaultEnvelope,
  loadStore,
  migrateStoreToEncrypted,
  redactStoreForDisplay,
  resolveVaultKey,
  saveStore,
  startEformsServer,
  upsertPayer,
  upsertRecipient,
  VAULT_ALG,
  VAULT_ENVELOPE_FORMAT,
} from '../src/index.ts';

function withTempDir(fn: (dir: string) => void | Promise<void>): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'sef-vault-'));
  return Promise.resolve(fn(dir)).finally(() => {
    rmSync(dir, { recursive: true, force: true });
  });
}

function withEnv(vars: Record<string, string | undefined>, fn: () => void | Promise<void>): Promise<void> {
  const prev = new Map<string, string | undefined>();
  for (const [k, v] of Object.entries(vars)) {
    prev.set(k, process.env[k]);
    if (v === undefined) Reflect.deleteProperty(process.env, k);
    else process.env[k] = v;
  }
  return Promise.resolve(fn()).finally(() => {
    for (const [k, v] of prev.entries()) {
      if (v === undefined) Reflect.deleteProperty(process.env, k);
      else process.env[k] = v;
    }
  });
}

describe('vault-crypto AES-256-GCM authenticated encryption and eforms store at-rest security', () => {
  it('round-trips passphrase (scrypt) and 32-byte key (hkdf-sha256) with fresh IVs', () => {
    const payload = JSON.stringify({ payerEin: '721234567', recipientSsn: '123456789' });
    const env1 = encryptVaultPayload(payload, 'eforms-passphrase-1', EFORMS_STORE_AAD);
    const env2 = encryptVaultPayload(payload, 'eforms-passphrase-1', EFORMS_STORE_AAD);
    assert.equal(env1.format, VAULT_ENVELOPE_FORMAT);
    assert.equal(env1.alg, VAULT_ALG);
    assert.equal(env1.kdf, 'scrypt');
    assert.notEqual(env1.iv, env2.iv);
    assert.notEqual(env1.salt, env2.salt);
    assert.notEqual(env1.ciphertext, env2.ciphertext);
    assert.equal(decryptVaultPayload(env1, 'eforms-passphrase-1', EFORMS_STORE_AAD), payload);

    const rawKey = randomBytes(32);
    const envRaw = encryptVaultPayload(payload, rawKey, EFORMS_STORE_AAD);
    assert.equal(envRaw.kdf, 'hkdf-sha256');
    assert.equal(decryptVaultPayload(envRaw, rawKey, EFORMS_STORE_AAD), payload);
    assert.equal(isVaultEnvelope(envRaw), true);
    assert.equal(isVaultEnvelope({ schemaVersion: 1 }), false);
    assert.equal(isVaultEnvelope(null), false);
  });

  it('fails closed on tampered ciphertext, auth tag, IV, salt, AAD, alg, kdf, or wrong key without leaking TINs/keys', () => {
    const secretPass = 'eforms-super-secret-pass';
    const payload = '{"payerTin":"721234567","recipientTin":"123456789"}';
    const env = encryptVaultPayload(payload, secretPass, EFORMS_STORE_AAD);

    const flipFirstByte = (b64: string): string => {
      const buf = Buffer.from(b64, 'base64');
      buf[0] = (buf[0] ?? 0) ^ 0xff;
      return buf.toString('base64');
    };

    const tamperedCases: unknown[] = [
      { ...env, ciphertext: flipFirstByte(env.ciphertext) },
      { ...env, tag: flipFirstByte(env.tag) },
      { ...env, iv: flipFirstByte(env.iv) },
      { ...env, salt: flipFirstByte(env.salt) },
      { ...env, aad: 'sovereign-payroll:payroll-store:v1' },
      { ...env, alg: 'aes-256-cbc' },
      { ...env, kdf: 'pbkdf2' },
      { ...env, tag: Buffer.alloc(8).toString('base64') },
      { ...env, iv: 999 },
      'not-an-envelope',
    ];

    for (const bad of tamperedCases) {
      assert.throws(
        () => decryptVaultPayload(bad, secretPass, EFORMS_STORE_AAD),
        (err: unknown) => err instanceof EformsError && err.code === 'VAULT_DECRYPT_FAILED',
      );
    }

    assert.throws(
      () => decryptVaultPayload(env, 'wrong-eforms-key', EFORMS_STORE_AAD),
      (err: unknown) => {
        assert.ok(err instanceof EformsError);
        assert.equal(err.code, 'VAULT_DECRYPT_FAILED');
        assert.ok(!err.message.includes('wrong-eforms-key'));
        assert.ok(!err.message.includes('721234567'));
        assert.ok(!err.message.includes('123456789'));
        return true;
      },
    );

    assert.throws(
      () => decryptVaultPayload(env, secretPass, 'other-purpose:v1'),
      (err: unknown) => err instanceof EformsError && err.code === 'VAULT_DECRYPT_FAILED',
    );
    assert.throws(
      () => encryptVaultPayload(payload, '   ', EFORMS_STORE_AAD),
      (err: unknown) => err instanceof EformsError && err.code === 'VAULT_KEY_INVALID',
    );
    assert.throws(
      () => encryptVaultPayload(payload, randomBytes(16), EFORMS_STORE_AAD),
      (err: unknown) => err instanceof EformsError && err.code === 'VAULT_KEY_INVALID',
    );
    assert.throws(
      () => encryptVaultPayload(payload, secretPass, '   '),
      (err: unknown) => err instanceof EformsError && err.code === 'INVALID_INPUT',
    );
  });

  it('persists store.json encrypted on disk with zero plaintext TIN substrings and 0600 permissions', async () => {
    await withTempDir((dir) => {
      const store = initStore(dir, 2026);
      const payerEin = '729876543';
      const recipientSsn = '555443322';
      upsertPayer(store, {
        id: 'payer-1',
        legalName: 'Infinite Systems LLC',
        tin: payerEin,
        address: { street: '100 Main St', city: 'Lake Charles', state: 'LA', zip: '70601' },
      });
      upsertRecipient(store, {
        id: 'rec-1',
        legalName: 'Jane Contractor',
        tin: recipientSsn,
        tinType: 'SSN',
        w9Status: 'verified',
        address: { street: '200 Oak Ave', city: 'Lake Charles', state: 'LA', zip: '70601' },
      });
      saveStore(dir, store);

      const storeFile = join(dir, 'store.json');
      const keyDir = process.env['SOVEREIGN_KEY_DIR'] ?? join(process.env['XDG_CONFIG_HOME'] ?? join(process.env['HOME'] ?? '', '.config'), 'sovereign-suite', 'keys');
      const digest = createHash('sha256').update('sovereign-eforms\0' + realpathSync(dir), 'utf8').digest('hex');
      const keyFile = join(keyDir, 'sovereign-eforms-' + digest.slice(0, 16) + '.key');
      const rawDisk = readFileSync(storeFile, 'utf8');

      assert.ok(!rawDisk.includes(payerEin), 'raw payer EIN must not appear on disk');
      assert.ok(!rawDisk.includes(recipientSsn), 'raw recipient SSN must not appear on disk');
      assert.ok(!rawDisk.includes('Jane Contractor'), 'recipient name must not appear on disk');
      assert.equal(isVaultEnvelope(JSON.parse(rawDisk) as unknown), true);

      if (process.platform !== 'win32') {
        assert.equal(statSync(storeFile).mode & 0o777, 0o600);
        assert.equal(statSync(keyFile).mode & 0o777, 0o600);
      }

      const reloaded = loadStore(dir);
      assert.equal(reloaded.payers[0]?.tin, payerEin);
      assert.equal(reloaded.recipients[0]?.tin, recipientSsn);
    });
  });

  it('enforces explicit key modes, env var priority, missing key fail-closed, bad perms, and symlink rejection', async () => {
    await withTempDir(async (dir) => {
      await withEnv(
        { SOVEREIGN_EFORMS_KEY: undefined, SOVEREIGN_VAULT_KEY: undefined, SOVEREIGN_VAULT_REQUIRE_KEY: undefined },
        () => {
          assert.throws(
            () => resolveVaultKey(dir, { requireExplicitKey: true }, 'write'),
            (err: unknown) => err instanceof EformsError && err.code === 'VAULT_KEY_REQUIRED',
          );
        },
      );

      await withEnv(
        { SOVEREIGN_EFORMS_KEY: 'primary-eforms-pass', SOVEREIGN_VAULT_KEY: 'shared-vault-pass' },
        () => {
          assert.equal(resolveVaultKey(dir, undefined, 'write'), 'primary-eforms-pass');
        },
      );
      await withEnv(
        { SOVEREIGN_EFORMS_KEY: undefined, SOVEREIGN_VAULT_KEY: 'shared-vault-pass' },
        () => {
          assert.equal(resolveVaultKey(dir, undefined, 'write'), 'shared-vault-pass');
        },
      );

      const store = initStore(dir, 2026, { vaultKey: 'explicit-eforms-1' });
      assert.equal(loadStore(dir, { vaultKey: 'explicit-eforms-1' }).settings.taxYear, store.settings.taxYear);
      assert.throws(
        () => loadStore(dir, { vaultKey: 'explicit-eforms-2' }),
        (err: unknown) => err instanceof EformsError && err.code === 'VAULT_DECRYPT_FAILED',
      );

      await withEnv(
        { SOVEREIGN_EFORMS_KEY: undefined, SOVEREIGN_VAULT_KEY: undefined, SOVEREIGN_VAULT_REQUIRE_KEY: undefined },
        () => {
          assert.throws(
            () => loadStore(dir),
            (err: unknown) => err instanceof EformsError && err.code === 'VAULT_KEY_REQUIRED',
          );
        },
      );

      const badKeyPath = join(dir, '..', basename(dir) + '-bad.key');
      writeFileSync(badKeyPath, 'not-valid-hex\n', { mode: 0o600 });
      assert.throws(
        () => resolveVaultKey(dir, { keyFilePath: badKeyPath }, 'read'),
        (err: unknown) => err instanceof EformsError && err.code === 'VAULT_KEY_INVALID',
      );

      if (process.platform !== 'win32') {
        const looseKeyPath = join(dir, '..', basename(dir) + '-loose.key');
        writeFileSync(looseKeyPath, randomBytes(32).toString('hex') + '\n', { mode: 0o600 });
        chmodSync(looseKeyPath, 0o644);
        assert.throws(
          () => resolveVaultKey(dir, { keyFilePath: looseKeyPath }, 'read'),
          (err: unknown) => err instanceof EformsError && err.code === 'VAULT_KEY_PERMISSIONS',
        );

        const linkKeyPath = join(dir, '..', basename(dir) + '-link.key');
        symlinkSync(badKeyPath, linkKeyPath);
        assert.throws(
          () => resolveVaultKey(dir, { keyFilePath: linkKeyPath }, 'read'),
          (err: unknown) => err instanceof EformsError && err.code === 'FS_SECURITY',
        );
      }

      // Corrupt JSON inside valid envelope fails closed
      const badEnv = encryptVaultPayload('{not valid json', 'explicit-eforms-1', EFORMS_STORE_AAD);
      writeFileSync(join(dir, 'store.json'), JSON.stringify(badEnv), { mode: 0o600 });
      assert.throws(
        () => loadStore(dir, { vaultKey: 'explicit-eforms-1' }),
        (err: unknown) => err instanceof EformsError && err.code === 'STORAGE_CORRUPT',
      );

      // Wrong schema inside valid envelope fails closed
      const wrongSchemaEnv = encryptVaultPayload(JSON.stringify({ schemaVersion: 99 }), 'explicit-eforms-1', EFORMS_STORE_AAD);
      writeFileSync(join(dir, 'store.json'), JSON.stringify(wrongSchemaEnv), { mode: 0o600 });
      assert.throws(
        () => loadStore(dir, { vaultKey: 'explicit-eforms-1' }),
        (err: unknown) => err instanceof EformsError && err.code === 'STORAGE_CORRUPT',
      );
    });
  });

  it('auto-migrates legacy plaintext store.json, supports explicit migration, and masks TINs on display/HTTP', async () => {
    await withTempDir(async (dir) => {
      assert.equal(migrateStoreToEncrypted(dir).migrated, false);

      const legacy = createEmptyStore(2026);
      upsertPayer(legacy, {
        id: 'p1',
        legalName: 'Legacy Payer LLC',
        tin: '721112222',
        address: { street: '1 Main', city: 'Lake Charles', state: 'LA', zip: '70601' },
      });
      upsertRecipient(legacy, {
        id: 'r1',
        legalName: 'Legacy Recipient',
        tin: '234567890',
        tinType: 'SSN',
        w9Status: 'verified',
        address: { street: '2 Oak', city: 'Lake Charles', state: 'LA', zip: '70601' },
      });
      const storeFile = join(dir, 'store.json');
      writeFileSync(storeFile, JSON.stringify(legacy, null, 2), 'utf8');

      // Explicit migration
      assert.equal(migrateStoreToEncrypted(dir, { vaultKey: 'mig-key-1' }).migrated, true);
      assert.equal(migrateStoreToEncrypted(dir, { vaultKey: 'mig-key-1' }).migrated, false);
      assert.ok(!readFileSync(storeFile, 'utf8').includes('721112222'));
      assert.ok(!readFileSync(storeFile, 'utf8').includes('234567890'));

      // Auto-migration on loadStore
      writeFileSync(storeFile, JSON.stringify(legacy, null, 2), 'utf8');
      const loaded = loadStore(dir, { vaultKey: 'mig-key-2' });
      assert.equal(loaded.payers[0]?.tin, '721112222');
      assert.ok(!readFileSync(storeFile, 'utf8').includes('234567890'));

      // Display redaction + HTTP /api/summary check
      const redacted = redactStoreForDisplay(loaded);
      assert.equal(redacted.payers[0]?.tin, '**-***2222');
      assert.equal(redacted.recipients[0]?.tin, '***-**-7890');

      const { server, url } = await startEformsServer({ dataDir: dir, vaultKey: 'mig-key-2' });
      try {
        const res = await fetch(`${url}/api/summary`);
        assert.equal(res.status, 200);
        const body = await res.text();
        assert.ok(!body.includes('721112222'));
        assert.ok(!body.includes('234567890'));
        assert.ok(body.includes('**-***2222'));
        assert.ok(body.includes('***-**-7890'));
      } finally {
        await new Promise<void>((r) => { server.close(() => { r(); }); });
      }

      // Corrupt plaintext fails closed on migrate
      writeFileSync(storeFile, JSON.stringify({ schemaVersion: 999 }), 'utf8');
      assert.throws(
        () => migrateStoreToEncrypted(dir, { vaultKey: 'mig-key-2' }),
        (err: unknown) => err instanceof EformsError && err.code === 'STORAGE_CORRUPT',
      );
    });
  });
});
