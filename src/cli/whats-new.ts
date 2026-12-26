/**
 * User-initiated What's New command. Local CHANGELOG.md and state file only.
 */
import { fail } from '../core/index.ts';
import { findPackageFacts } from '../support/package-facts.ts';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeChangelogDelta } from './changelog-delta.ts';
import { formatChangelogDelta } from './changelog-format.ts';
import { readLocalChangelogMarkdown } from './changelog-load.ts';
import {
  isVaultStatePath,
  markVersionSeen,
  readLastSeenVersion,
  resolveWhatsNewStatePath,
  shouldShowWhatsNew,
} from './whats-new-state.ts';

const CLI_VERSION = findPackageFacts(dirname(fileURLToPath(import.meta.url))).version;

/** Show dismissible first-launch notes, or the full changelog with --all. */
export function cmdWhatsNew(flags: ReadonlyMap<string, string>): unknown {
  const statePath = resolveStatePath(flags);
  if (isVaultStatePath(statePath)) fail('FS_SECURITY', 'Refusing vault path for Whats New state.');
  return emitWhatsNew(flags, statePath);
}

function emitWhatsNew(flags: ReadonlyMap<string, string>, statePath: string): unknown {
  const all = flags.get('all') === 'true';
  const peek = flags.get('peek') === 'true';
  const markdown = readLocalChangelogMarkdown(fileURLToPath(import.meta.url), process.cwd()) ?? '';
  const fromVersion = all ? '0.0.0' : (readLastSeenVersion(statePath) ?? '0.0.0');
  const delta = computeChangelogDelta(markdown, fromVersion, CLI_VERSION);
  const show = all || shouldShowWhatsNew(statePath, CLI_VERSION);
  persistWhatsNew(show, peek, statePath);
  return whatsNewPayload(show, peek, delta);
}

function persistWhatsNew(show: boolean, peek: boolean, statePath: string): void {
  if (show && !peek) markVersionSeen(statePath, CLI_VERSION);
}

function whatsNewPayload(show: boolean, peek: boolean, delta: ReturnType<typeof computeChangelogDelta>): unknown {
  return {
    show,
    version: CLI_VERSION,
    dismissed: show && !peek,
    delta,
    whatsNew: show ? formatChangelogDelta(delta, 'text') : 'No unseen release notes.\n',
  };
}

function resolveStatePath(flags: ReadonlyMap<string, string>): string {
  const flagged = flags.get('state');
  if (flagged !== undefined && flagged.trim() !== '') return flagged.trim();
  return resolveWhatsNewStatePath(process.env);
}
