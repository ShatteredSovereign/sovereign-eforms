/**
 * Multi-version changelog delta aggregator. Fail-safe: invalid input yields an empty delta.
 */
import { parseGitHubReleases } from './changelog-github.ts';
import {
  compareSemver,
  normalizeVersion,
  parseChangelogMarkdown,
  type ChangelogDelta,
  type ChangelogRelease,
} from './changelog-parse.ts';

export type { ChangelogDelta };

/**
 * Aggregate every release strictly greater than `fromVersion` and less than or
 * equal to `toVersion`. Never throws.
 */
export function computeChangelogDelta(
  source: unknown,
  fromVersion: unknown,
  toVersion: unknown,
): ChangelogDelta {
  const from = typeof fromVersion === 'string' ? fromVersion : '';
  const to = typeof toVersion === 'string' ? toVersion : '';
  const fromNorm = normalizeVersion(from);
  const toNorm = normalizeVersion(to);
  if (fromNorm === null || toNorm === null) return emptyDelta(from, to);
  return buildDelta(from, to, selectDeltaReleases(loadReleases(source), fromNorm, toNorm));
}

function loadReleases(source: unknown): ChangelogRelease[] {
  if (typeof source === 'string') return parseChangelogMarkdown(source);
  if (Array.isArray(source)) return parseGitHubReleases(source);
  return [];
}

function selectDeltaReleases(
  releases: readonly ChangelogRelease[],
  fromNorm: string,
  toNorm: string,
): ChangelogRelease[] {
  const selected = releases.filter((release) => isReleaseInDelta(release, fromNorm, toNorm));
  selected.sort((a, b) => compareSemver(b.version, a.version));
  return selected;
}

function isReleaseInDelta(release: ChangelogRelease, fromNorm: string, toNorm: string): boolean {
  if (release.version === 'unreleased') return false;
  const version = normalizeVersion(release.version);
  if (version === null) return false;
  return compareSemver(version, fromNorm) > 0 && compareSemver(version, toNorm) <= 0;
}

function buildDelta(from: string, to: string, releases: readonly ChangelogRelease[]): ChangelogDelta {
  return {
    fromVersion: from,
    toVersion: to,
    releases,
    features: flattenGroup(releases, 'features'),
    bugFixes: flattenGroup(releases, 'bugFixes'),
    taxLawUpdates: flattenGroup(releases, 'taxLawUpdates'),
    changed: flattenGroup(releases, 'changed'),
  };
}

function flattenGroup(
  releases: readonly ChangelogRelease[],
  group: 'features' | 'bugFixes' | 'taxLawUpdates' | 'changed',
): string[] {
  const items: string[] = [];
  for (const release of releases) items.push(...release[group]);
  return items;
}

function emptyDelta(fromVersion: string, toVersion: string): ChangelogDelta {
  return {
    fromVersion,
    toVersion,
    releases: [],
    features: [],
    bugFixes: [],
    taxLawUpdates: [],
    changed: [],
  };
}
