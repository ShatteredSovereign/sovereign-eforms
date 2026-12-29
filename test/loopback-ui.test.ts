/**
 * Loopback-only UI bind checks, safe browser-launcher argv, and detached non-TTY survival.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  assertLoopbackHost,
  assertLoopbackOpenUrl,
  browserLaunchPlan,
  EformsError,
  initStore,
  openLoopbackBrowser,
  startEformsServer,
} from '../src/index.ts';
import { runCli } from '../src/cli/main.ts';
import { resolveModuleDataDir } from '../src/module-contract/index.ts';
import { cmdUi, holdUiUntilSignal, isUiCommand, shouldOpenBrowser, stopActiveUiServer } from '../src/cli/ui-launch.ts';

const BIN = fileURLToPath(new URL('../src/cli/bin.ts', import.meta.url));

async function capture(argv: readonly string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  const out: string[] = [];
  const err: string[] = [];
  const code = await runCli(argv, (s) => out.push(s), (s) => err.push(s));
  return { code, stdout: out.join(''), stderr: err.join('') };
}

function waitForStdout(child: ReturnType<typeof spawn>): Promise<string> {
  return new Promise((resolve, reject) => {
    let buf = '';
    child.stdout?.on('data', (chunk: Buffer | string) => {
      buf += String(chunk);
      if (buf.includes('"url"') && buf.trim().endsWith('}')) resolve(buf);
    });
    child.once('exit', (code) => {
      reject(new Error(`UI process exited early: ${String(code)} ${buf}`));
    });
  });
}

function waitForExit(child: ReturnType<typeof spawn>): Promise<void> {
  return new Promise((resolve) => {
    if (child.exitCode !== null) {
      resolve();
      return;
    }
    child.once('exit', () => { resolve(); });
  });
}

describe('loopback UI host validation and browser launcher', () => {
  it('accepts loopback hosts and rejects 0.0.0.0 and other non-loopback binds', async () => {
    assert.equal(assertLoopbackHost(undefined), '127.0.0.1');
    assert.equal(assertLoopbackHost('localhost'), '127.0.0.1');
    assert.equal(assertLoopbackHost('127.0.0.1'), '127.0.0.1');
    assert.throws(() => assertLoopbackHost('0.0.0.0'), (err: unknown) => err instanceof EformsError);
    assert.throws(() => assertLoopbackHost('192.168.1.10'), (err: unknown) => err instanceof EformsError);
    const denied = await capture(['ui', '--data-dir', tmpdir(), '--host', '0.0.0.0', '--no-open']);
    assert.equal(denied.code, 1);
    assert.ok(denied.stderr.includes('non-loopback') || denied.stderr.includes('0.0.0.0'));
  });

  it('builds shell-free detached browser launcher args for Ubuntu, macOS, and Windows', () => {
    const url = 'http://127.0.0.1:8787/';
    for (const runtime of ['linux', 'darwin', 'win32'] as const) {
      const plan = browserLaunchPlan(url, runtime);
      assert.equal(plan.options.shell, false);
      assert.equal(plan.options.detached, true);
      assert.equal(plan.options.stdio, 'ignore');
      assert.equal(plan.args.at(-1), url);
    }
    assert.equal(browserLaunchPlan(url, 'linux').command, 'xdg-open');
    assert.equal(browserLaunchPlan(url, 'darwin').command, 'open');
    assert.equal(browserLaunchPlan(url, 'win32').command, 'explorer.exe');
    assert.equal(assertLoopbackOpenUrl('http://localhost:8787/eforms'), 'http://localhost:8787/eforms');
    assert.throws(() => assertLoopbackOpenUrl('http://0.0.0.0:8787/'), EformsError);
    assert.throws(() => assertLoopbackOpenUrl('https://127.0.0.1:8787/'), EformsError);
    assert.throws(() => browserLaunchPlan('http://example.com/', 'linux'), EformsError);

    const calls: { command: string; args: readonly string[]; detached: boolean; shell: boolean }[] = [];
    openLoopbackBrowser(url, (command, args, options) => {
      calls.push({ command, args, detached: options.detached === true, shell: options.shell === true });
      return { unref() { /* detached child */ } };
    }, 'linux');
    assert.equal(calls.length, 1);
    assert.equal(calls[0]?.command, 'xdg-open');
    assert.deepEqual(calls[0]?.args, [url]);
    assert.equal(calls[0]?.shell, false);
    assert.equal(calls[0]?.detached, true);
  });

  it('honors --open / --no-open without requiring a TTY default in CI', () => {
    assert.equal(shouldOpenBrowser(new Map([['no-open', 'true']]), true, false), false);
    assert.equal(shouldOpenBrowser(new Map([['open', 'true']]), false, true), true);
    assert.equal(shouldOpenBrowser(new Map(), false, true), false);
    assert.throws(() => shouldOpenBrowser(new Map([['open', 'true'], ['no-open', 'true']]), true, false), EformsError);
  });

  it('starts a loopback server and serves the entity-profile import panel', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sef-ui-loop-'));
    try {
      initStore(dir, 2026);
      const { server, url } = await startEformsServer({ dataDir: dir, port: 0, host: '127.0.0.1' });
      try {
        const html = await (await fetch(url)).text();
        assert.ok(html.includes('id="entity-profile"'));
        assert.ok(html.includes('Import business profile'));
        const imported = await fetch(`${url}/api/entity-profile`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            schemaVersion: 'sovereign.entity-profile.v1',
            legalName: 'UI Payer LLC',
            ein: '81-2345678',
            address: { street: '100 Main St', city: 'Lake Charles', state: 'LA', zip: '70601' },
            phone: '3375550100',
            email: 'filings@example.com',
          }),
        });
        assert.equal(imported.status, 200);
        const summary = await imported.json() as { maskedTin: string; legalName: string };
        assert.equal(summary.legalName, 'UI Payer LLC');
        assert.equal(summary.maskedTin, '**-***5678');
        assert.equal(JSON.stringify(summary).includes('812345678'), false);
        assert.equal(JSON.stringify(summary).includes('81-2345678'), false);
        const denied = await new Promise<number>((resolveStatus, rejectStatus) => {
          const req = request(url, { headers: { Host: 'example.com' } }, (res) => {
            res.resume();
            resolveStatus(res.statusCode ?? 0);
          });
          req.on('error', rejectStatus);
          req.end();
        });
        assert.equal(denied, 400);
      } finally {
        await new Promise<void>((done) => server.close(() => { done(); }));
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('sef ui launcher coverage', () => {
  it('starts cmdUi, honors --open with injected spawn, and identifies the ui command', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sef-ui-cmd-'));
    try {
      initStore(resolveModuleDataDir(dir), 2026);
      assert.equal(isUiCommand(['ui']), true);
      assert.equal(isUiCommand(['payer']), false);
      const closed = await cmdUi(new Map([['data-dir', dir], ['port', '0'], ['host', '127.0.0.1'], ['no-open', 'true']]));
      assert.equal(closed.opened, false);
      assert.equal(closed.bind, '127.0.0.1');
      const page = await fetch(closed.url);
      assert.equal(page.status, 200);
      await stopActiveUiServer();

      const calls: string[] = [];
      const opened = await cmdUi(
        new Map([['data-dir', dir], ['port', '0'], ['host', 'localhost'], ['open', 'true']]),
        (command, args) => {
          calls.push(command, ...args);
          return { unref() { /* detached child */ } };
        },
      );
      assert.equal(opened.opened, true);
      assert.equal(calls[0], process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer.exe' : 'xdg-open');
      assert.ok(calls.at(-1)?.startsWith('http://127.0.0.1:'));
      await stopActiveUiServer();
    } finally {
      await stopActiveUiServer();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('releases holdUiUntilSignal on SIGTERM without reading stdin', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sef-ui-hold-'));
    try {
      initStore(resolveModuleDataDir(dir), 2026);
      const started = await cmdUi(new Map([['data-dir', dir], ['port', '0'], ['no-open', 'true']]));
      const held = holdUiUntilSignal();
      process.emit('SIGTERM');
      await held;
      await assert.rejects(() => fetch(started.url));
    } finally {
      await stopActiveUiServer();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('detached non-TTY UI survival', () => {
  it('keeps sef ui alive when stdin is closed and no TTY is attached', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sef-ui-detach-'));
    initStore(resolveModuleDataDir(dir), 2026);
    const child = spawn(process.execPath, [BIN, 'ui', '--data-dir', dir, '--port', '0', '--host', '127.0.0.1', '--no-open'], {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, CI: '1' },
    });
    try {
      const stdout = await waitForStdout(child);
      const parsed = JSON.parse(stdout.trim()) as { url?: string; bind?: string };
      assert.equal(parsed.bind, '127.0.0.1');
      assert.ok(parsed.url?.startsWith('http://127.0.0.1:'));
      const first = await fetch(parsed.url ?? '');
      assert.equal(first.status, 200);
      const exited = waitForExit(child).then(() => 'exit' as const);
      const second = await Promise.race([fetch(parsed.url ?? ''), exited]);
      assert.notEqual(second, 'exit');
      if (second === 'exit') return;
      assert.equal(second.status, 200);
      assert.ok((await second.text()).includes('Sovereign eForms'));
      assert.equal(child.exitCode, null);
    } finally {
      child.kill();
      await waitForExit(child);
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
