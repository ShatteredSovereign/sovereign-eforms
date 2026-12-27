/**
 * Explicit opt-in manual version check (zero telemetry; never runs unless user invokes check-update).
 * Changelog notes come from the local CHANGELOG.md only.
 */
import { fileURLToPath } from 'node:url';
import { computeChangelogDelta, type ChangelogDelta } from './changelog-delta.ts';
import { formatChangelogDelta } from './changelog-format.ts';
import { readLocalChangelogMarkdown } from './changelog-load.ts';

export const PACKAGE_NAME = 'sovereign-eforms';
export const CURRENT_VERSION = '0.2.1';

/** Structured outcome of an explicit user-invoked npm registry version check. */
export interface UpdateCheckResult {
  readonly packageName: string;
  readonly currentVersion: string;
  readonly latestVersion: string | null;
  readonly updateAvailable: boolean;
  readonly note: string;
  readonly changelogDelta: ChangelogDelta;
  readonly whatsNew: string;
}

interface RegistryCheck {
  readonly latestVersion: string | null;
  readonly updateAvailable: boolean;
  readonly note: string;
}

/** Render a human-readable update report with versions, status, and changelog notes. */
export function formatUpdateCheckText(result: UpdateCheckResult): string {
  const latest = result.latestVersion ?? 'unavailable';
  const lines = [
    `Current version: ${result.currentVersion}`,
    `Latest version: ${latest}`,
    `Update status: ${updateStatusLabel(result)}`,
    result.note,
    '',
    result.whatsNew.trimEnd(),
  ];
  return `${lines.join('\n')}\n`;
}

/** Render structured JSON for `--json`, or concise human-readable text by default. */
export function formatUpdateCheckOutput(result: UpdateCheckResult, asJson: boolean): string {
  return asJson ? `${JSON.stringify(result, null, 2)}\n` : formatUpdateCheckText(result);
}

/** CLI handler: human-readable by default; structured JSON only when `--json` is set. */
export async function cmdCheckUpdate(flags: ReadonlyMap<string, string>): Promise<string> {
  return formatUpdateCheckOutput(await checkForUpdate(), flags.has('json'));
}

function updateStatusLabel(result: UpdateCheckResult): string {
  if (result.latestVersion === null) return 'Unable to check';
  return result.updateAvailable ? 'Update available' : 'Up to date';
}

/** Check npm registry for the latest published version only when explicitly invoked by the user. */
export async function checkForUpdate(
  fetchImpl: typeof fetch = fetch,
  changelogMarkdown?: string,
): Promise<UpdateCheckResult> {
  const registry = await queryRegistry(fetchImpl);
  const markdown = changelogMarkdown ?? readLocalChangelogMarkdown(fileURLToPath(import.meta.url), process.cwd()) ?? '';
  const toVersion = registry.latestVersion ?? CURRENT_VERSION;
  const changelogDelta = computeChangelogDelta(markdown, CURRENT_VERSION, toVersion);
  return {
    packageName: PACKAGE_NAME,
    currentVersion: CURRENT_VERSION,
    latestVersion: registry.latestVersion,
    updateAvailable: registry.updateAvailable,
    note: registry.note,
    changelogDelta,
    whatsNew: formatChangelogDelta(changelogDelta, 'text'),
  };
}

async function queryRegistry(fetchImpl: typeof fetch): Promise<RegistryCheck> {
  try {
    const res = await fetchImpl(`https://registry.npmjs.org/${PACKAGE_NAME}/latest`, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      return { latestVersion: null, updateAvailable: false, note: `Registry returned HTTP ${res.status}` };
    }
    return registryFromBody(await res.json());
  } catch {
    return { latestVersion: null, updateAvailable: false, note: 'Offline or registry unreachable.' };
  }
}

function registryFromBody(data: unknown): RegistryCheck {
  const latest = latestFromBody(data);
  const updateAvailable = latest !== null && latest !== CURRENT_VERSION;
  return {
    latestVersion: latest,
    updateAvailable,
    note: updateAvailable ? `Update available: ${latest}. Run "npm install -g ${PACKAGE_NAME}@latest"` : 'Up to date.',
  };
}

function latestFromBody(data: unknown): string | null {
  if (typeof data !== 'object' || data === null) return null;
  const version = (data as { version?: unknown }).version;
  return typeof version === 'string' ? version : null;
}