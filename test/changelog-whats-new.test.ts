/**
 * Keep-a-Changelog delta aggregation and dismissible What's New state.
 */
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import { checkForUpdate } from '../src/cli/check-update.ts';
import { computeChangelogDelta } from '../src/cli/changelog-delta.ts';
import { formatChangelogDelta } from '../src/cli/changelog-format.ts';
import { parseGitHubReleases } from '../src/cli/changelog-github.ts';
import { readLocalChangelogMarkdown } from '../src/cli/changelog-load.ts';
import { parseChangelogMarkdown } from '../src/cli/changelog-parse.ts';
import {
  isVaultStatePath,
  markVersionSeen,
  readLastSeenVersion,
  resolveWhatsNewStatePath,
  shouldShowWhatsNew,
} from '../src/cli/whats-new-state.ts';
import { runCli } from '../src/cli/main.ts';

const SAMPLE = `# Changelog

## [Unreleased]

### Features

- Hidden unreleased note

## [0.3.0] - 2026-12-20

### Features

- Added nested archive masking

### Bug fixes

- Fixed unknown-client export

### Tax-law updates

- Documented TY2026 floors

## [0.2.0] - 2026-12-10

### Features

- Added client rollover
`;

describe('changelog delta and What\'s New state', () => {
  it('parses Features, Bug fixes, and Tax-law updates and aggregates a multi-version delta', () => {
    const releases = parseChangelogMarkdown(SAMPLE);
    assert.equal(releases[0]?.version, 'unreleased');
    const delta = computeChangelogDelta(SAMPLE, '0.1.0', '0.3.0');
    assert.deepEqual(delta.features, ['Added nested archive masking', 'Added client rollover']);
    assert.deepEqual(delta.bugFixes, ['Fixed unknown-client export']);
    assert.deepEqual(delta.taxLawUpdates, ['Documented TY2026 floors']);
    assert.equal(computeChangelogDelta(SAMPLE, 'bad', '0.3.0').features.length, 0);
    assert.equal(parseChangelogMarkdown('').length, 0);
    assert.equal(parseGitHubReleases(null).length, 0);
    assert.equal(parseGitHubReleases([{ tag_name: '' }]).length, 0);
    assert.equal(parseGitHubReleases(['nope']).length, 0);
    const synthesized = parseGitHubReleases([{ tag_name: 'v0.4.0', body: '- Added synthesized note\n', published_at: '2026-12-21T12:00:00Z' }]);
    assert.equal(synthesized[0]?.features[0], 'Added synthesized note');
    assert.equal(parseGitHubReleases([{ tag_name: 'not-semver', body: '- x' }]).length, 0);
    const unsectioned = parseChangelogMarkdown('## [0.5.0]\n\n- Added loose feature\n- Fixed loose bug\n- Tax-law loose update\n- Other change\n- \n');
    assert.equal(unsectioned[0]?.features[0], 'Added loose feature');
    assert.equal(unsectioned[0]?.bugFixes[0], 'Fixed loose bug');
    assert.equal(unsectioned[0]?.taxLawUpdates[0], 'Tax-law loose update');
    assert.equal(computeChangelogDelta(42, '0.1.0', '0.2.0').features.length, 0);
    assert.ok(formatChangelogDelta({ fromVersion: '0.1.0', toVersion: '0.2.0' }, 'markdown').includes('No documented changes'));
    const fromGh = computeChangelogDelta([
      { tag_name: 'v0.2.0', body: '## [0.2.0] - 2026-12-10\n\n### Features\n\n- Added client rollover\n', published_at: '2026-12-10T00:00:00Z' },
    ], '0.1.0', '0.2.0');
    assert.equal(fromGh.features[0], 'Added client rollover');
    assert.ok(formatChangelogDelta(delta, 'text').includes('What\'s New'));
    assert.ok(formatChangelogDelta(delta, 'markdown').includes('### New Features'));
    assert.ok(formatChangelogDelta(delta, 'json').includes('bugFixes'));
    assert.ok(formatChangelogDelta(null, 'text').includes('No documented changes'));
  });

  it('refuses vault paths and shows What\'s New until dismissed', () => {
    const dir = mkdtempSync(join(tmpdir(), 'sef-whats-'));
    try {
      const statePath = join(dir, 'whats-new.json');
      assert.equal(shouldShowWhatsNew(statePath, '0.1.0'), true);
      assert.equal(markVersionSeen(statePath, '0.1.0'), true);
      assert.equal(readLastSeenVersion(statePath), '0.1.0');
      assert.equal(shouldShowWhatsNew(statePath, '0.1.0'), false);
      assert.equal(shouldShowWhatsNew(statePath, '0.2.0'), true);
      const vaultPath = join(dir, 'vault', 'whats-new.json');
      assert.equal(isVaultStatePath(vaultPath), true);
      assert.equal(readLastSeenVersion(vaultPath), null);
      assert.equal(markVersionSeen(vaultPath, '0.1.0'), false);
      assert.equal(readLastSeenVersion(''), null);
      writeFileSync(statePath, '{', 'utf8');
      assert.equal(readLastSeenVersion(statePath), null);
      assert.ok(resolveWhatsNewStatePath({ SOVEREIGN_WHATS_NEW_STATE: statePath }).endsWith('whats-new.json'));
      assert.ok(resolveWhatsNewStatePath({ XDG_CONFIG_HOME: dir }, dir).includes('sovereign-eforms'));
      assert.ok(resolveWhatsNewStatePath({}, dir).includes('.config'));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('attaches a local changelog delta to user-initiated check-update and runs whats-new', async () => {
    const markdown = readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8');
    const up = await checkForUpdate(
      () => Promise.resolve(new Response(JSON.stringify({ version: '0.2.0' }), { status: 200 })),
      markdown,
    );
    assert.equal(up.updateAvailable, true);
    assert.ok(up.whatsNew.includes('What\'s New'));
    const noVersion = await checkForUpdate(() => Promise.resolve(new Response(JSON.stringify({}), { status: 200 })), markdown);
    assert.equal(noVersion.latestVersion, null);
    const nonObject = await checkForUpdate(() => Promise.resolve(new Response('[]', { status: 200 })), markdown);
    assert.equal(nonObject.latestVersion, null);
    const local = readLocalChangelogMarkdown(fileURLToPath(new URL('../src/cli/changelog-load.ts', import.meta.url)), process.cwd());
    assert.ok(local?.includes('Keep a Changelog'));
    assert.equal(readLocalChangelogMarkdown(undefined, ''), null);
    assert.equal(readLocalChangelogMarkdown('/no/such/changelog-load.ts', '/no/such/cwd-for-changelog'), null);

    const dir = mkdtempSync(join(tmpdir(), 'sef-wn-cli-'));
    try {
      const statePath = join(dir, 'seen.json');
      const out: string[] = [];
      const err: string[] = [];
      assert.equal(await runCli(['whats-new', '--peek', '--state', statePath], (s) => out.push(s), (s) => err.push(s)), 0);
      const first = JSON.parse(out.join('')) as { show: boolean; dismissed: boolean };
      assert.equal(first.show, true);
      assert.equal(first.dismissed, false);
      out.length = 0;
      assert.equal(await runCli(['whats-new', '--state', statePath], (s) => out.push(s), (s) => err.push(s)), 0);
      const dismissed = JSON.parse(out.join('')) as { dismissed: boolean };
      assert.equal(dismissed.dismissed, true);
      out.length = 0;
      assert.equal(await runCli(['whats-new', '--state', statePath], (s) => out.push(s), (s) => err.push(s)), 0);
      assert.equal((JSON.parse(out.join('')) as { show: boolean }).show, false);
      out.length = 0;
      assert.equal(await runCli(['whats-new', '--all', '--state', statePath], (s) => out.push(s), (s) => err.push(s)), 0);
      assert.equal((JSON.parse(out.join('')) as { show: boolean }).show, true);
      const vault = join(dir, 'sovereign-vault', 'seen.json');
      assert.equal(await runCli(['whats-new', '--state', vault], (s) => out.push(s), (s) => err.push(s)), 1);
      assert.ok(err.join('').includes('FS_SECURITY') || err.join('').includes('vault'));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
