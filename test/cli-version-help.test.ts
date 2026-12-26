/**
 * Regression tests for sef --version / -V / -v and --help / -h [--json].
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { runCli } from '../src/cli/main.ts';

const PKG_VERSION = (JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string }).version;

async function capture(argv: readonly string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  const out: string[] = [];
  const err: string[] = [];
  const code = await runCli(argv, (s) => out.push(s), (s) => err.push(s));
  return { code, stdout: out.join(''), stderr: err.join('') };
}

describe('sef CLI version & help flags', () => {
  it('prints package.json version cleanly on --version, -V, -v, and version', async () => {
    for (const flag of ['--version', '-V', '-v', 'version']) {
      const res = await capture([flag]);
      assert.equal(res.code, 0, `expected exit 0 for ${flag}`);
      assert.equal(res.stdout, `${PKG_VERSION}\n`, `expected clean version for ${flag}`);
      assert.equal(res.stderr, '');
    }
  });

  it('prints human-readable help by default on --help, -h, help, and empty argv', async () => {
    for (const argv of [['--help'], ['-h'], ['help'], []]) {
      const res = await capture(argv);
      assert.equal(res.code, 0);
      assert.ok(res.stdout.startsWith('sovereign-eforms (sef)'), `expected plain-text help for ${JSON.stringify(argv)}`);
      assert.ok(res.stdout.includes('Commands:'));
      assert.throws(() => JSON.parse(res.stdout), 'default help should not be JSON');
    }
  });

  it('preserves structured JSON help when --json is passed', async () => {
    const res = await capture(['--help', '--json']);
    assert.equal(res.code, 0);
    const parsed = JSON.parse(res.stdout) as { help: string };
    assert.ok(parsed.help.includes('sovereign-eforms (sef)'));
  });
});
