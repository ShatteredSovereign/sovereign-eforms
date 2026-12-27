/**
 * Deterministic CLI tests for `sef check-update` default text and `--json` output.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { CURRENT_VERSION, formatUpdateCheckOutput, formatUpdateCheckText, type UpdateCheckResult } from '../src/cli/check-update.ts';
import { runCli } from '../src/cli/main.ts';

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

function mockRegistry(version: string | null, status = 200): void {
  globalThis.fetch = (): Promise<Response> => {
    if (version === null) return Promise.reject(new Error('offline'));
    return Promise.resolve(new Response(JSON.stringify({ version }), { status }));
  };
}

async function capture(argv: readonly string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  const out: string[] = [];
  const err: string[] = [];
  const code = await runCli(argv, (s) => out.push(s), (s) => err.push(s));
  return { code, stdout: out.join(''), stderr: err.join('') };
}

function sampleResult(overrides: Partial<UpdateCheckResult> = {}): UpdateCheckResult {
  return {
    packageName: 'sovereign-eforms',
    currentVersion: CURRENT_VERSION,
    latestVersion: '0.2.0',
    updateAvailable: true,
    note: 'Update available: 0.2.0. Run "npm install -g sovereign-eforms@latest"',
    changelogDelta: {
      fromVersion: CURRENT_VERSION,
      toVersion: '0.2.0',
      releases: [],
      features: ['Added sample feature'],
      bugFixes: [],
      taxLawUpdates: [],
      changed: [],
    },
    whatsNew: "What's New (v0.1.0 -> v0.2.0)\n\nNew Features\n- Added sample feature\n",
    ...overrides,
  };
}

describe('sef check-update output formats', { concurrency: 1 }, () => {
  it('prints human-readable text by default and structured JSON only with --json', async () => {
    mockRegistry('0.2.0');
    const plain = await capture(['check-update']);
    assert.equal(plain.code, 0);
    assert.equal(plain.stderr, '');
    assert.throws(() => JSON.parse(plain.stdout), 'default check-update output should not be JSON');
    assert.ok(plain.stdout.includes(`Current version: ${CURRENT_VERSION}`));
    assert.ok(plain.stdout.includes('Latest version: 0.2.0'));
    assert.ok(plain.stdout.includes('Update status: Update available'));
    assert.ok(plain.stdout.includes("What's New") || plain.stdout.includes('No documented changes'));
    assert.equal(plain.stdout.startsWith('{'), false);

    const json = await capture(['check-update', '--json']);
    assert.equal(json.code, 0);
    const parsed = JSON.parse(json.stdout) as UpdateCheckResult;
    assert.equal(parsed.packageName, 'sovereign-eforms');
    assert.equal(parsed.currentVersion, CURRENT_VERSION);
    assert.equal(parsed.latestVersion, '0.2.0');
    assert.equal(parsed.updateAvailable, true);
    assert.equal(typeof parsed.note, 'string');
    assert.equal(typeof parsed.whatsNew, 'string');
    assert.ok(parsed.changelogDelta);
    assert.equal(json.stdout.startsWith('{'), true);
  });

  it('reports up-to-date and unreachable registry states in human-readable text', async () => {
    mockRegistry(CURRENT_VERSION);
    const same = await capture(['check-update']);
    assert.equal(same.code, 0);
    assert.ok(same.stdout.includes('Update status: Up to date'));
    assert.ok(same.stdout.includes(`Latest version: ${CURRENT_VERSION}`));
    assert.throws(() => JSON.parse(same.stdout));

    mockRegistry(null);
    const offline = await capture(['check-update']);
    assert.equal(offline.code, 0);
    assert.ok(offline.stdout.includes('Latest version: unavailable'));
    assert.ok(offline.stdout.includes('Update status: Unable to check'));
    assert.throws(() => JSON.parse(offline.stdout));
  });

  it('formats sample results as text or JSON without contacting the registry', () => {
    const result = sampleResult();
    const text = formatUpdateCheckText(result);
    assert.ok(text.includes('Current version: 0.1.0'));
    assert.ok(text.includes('Latest version: 0.2.0'));
    assert.ok(text.includes('Update status: Update available'));
    assert.ok(text.includes('Added sample feature'));
    assert.throws(() => JSON.parse(text));
    const encoded = formatUpdateCheckOutput(result, true);
    assert.deepEqual(JSON.parse(encoded), result);
    const unavailable = formatUpdateCheckText(sampleResult({
      latestVersion: null,
      updateAvailable: false,
      note: 'Offline or registry unreachable.',
      whatsNew: 'No documented changes in this range.\n',
    }));
    assert.ok(unavailable.includes('Latest version: unavailable'));
    assert.ok(unavailable.includes('Update status: Unable to check'));
  });
});
