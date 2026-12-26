/**
 * Format a changelog delta as a concise What's New report. Never throws.
 */
import { changelogDeltaHasNotes, normalizeVersion, type ChangelogDelta } from './changelog-parse.ts';

/** Output formats supported by formatChangelogDelta. */
export type ChangelogDeltaFormat = 'text' | 'markdown' | 'json';

const GROUP_TITLES = [
  ['features', 'New Features'],
  ['bugFixes', 'Bug Fixes'],
  ['taxLawUpdates', 'Tax-Law / Statutory Updates'],
  ['changed', 'Changed'],
] as const;

/** Render a What's New report for `delta`. Unknown formats fall back to text. */
export function formatChangelogDelta(delta: unknown, format: ChangelogDeltaFormat = 'text'): string {
  const safe = asDelta(delta);
  if (format === 'json') return `${JSON.stringify(safe, null, 2)}\n`;
  if (format === 'markdown') return renderMarkdown(safe);
  return renderText(safe);
}

function asDelta(delta: unknown): ChangelogDelta {
  if (typeof delta !== 'object' || delta === null) return emptySafeDelta();
  const record = delta as Record<string, unknown>;
  return {
    fromVersion: typeof record['fromVersion'] === 'string' ? record['fromVersion'] : '',
    toVersion: typeof record['toVersion'] === 'string' ? record['toVersion'] : '',
    releases: Array.isArray(record['releases']) ? record['releases'] as ChangelogDelta['releases'] : [],
    features: stringList(record['features']),
    bugFixes: stringList(record['bugFixes']),
    taxLawUpdates: stringList(record['taxLawUpdates']),
    changed: stringList(record['changed']),
  };
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string');
}

function emptySafeDelta(): ChangelogDelta {
  return {
    fromVersion: '',
    toVersion: '',
    releases: [],
    features: [],
    bugFixes: [],
    taxLawUpdates: [],
    changed: [],
  };
}

function renderText(delta: ChangelogDelta): string {
  const lines = [`What's New (${displayVersion(delta.fromVersion)} -> ${displayVersion(delta.toVersion)})`, ''];
  if (!changelogDeltaHasNotes(delta)) {
    lines.push('No documented changes in this range.');
    return `${lines.join('\n')}\n`;
  }
  appendGroups(lines, delta, false);
  return `${lines.join('\n')}\n`;
}

function renderMarkdown(delta: ChangelogDelta): string {
  const lines = [`## What's New (${displayVersion(delta.fromVersion)} -> ${displayVersion(delta.toVersion)})`, ''];
  if (!changelogDeltaHasNotes(delta)) {
    lines.push('No documented changes in this range.');
    return `${lines.join('\n')}\n`;
  }
  appendGroups(lines, delta, true);
  return `${lines.join('\n')}\n`;
}

function appendGroups(lines: string[], delta: ChangelogDelta, markdown: boolean): void {
  for (const [key, title] of GROUP_TITLES) appendGroup(lines, delta[key], title, markdown);
  if (lines[lines.length - 1] === '') lines.pop();
}

function appendGroup(lines: string[], items: readonly string[], title: string, markdown: boolean): void {
  if (items.length === 0) return;
  lines.push(markdown ? `### ${title}` : title);
  if (markdown) lines.push('');
  for (const item of items) lines.push(`- ${item}`);
  lines.push('');
}

function displayVersion(raw: string): string {
  const normalized = normalizeVersion(raw);
  return normalized === null ? raw : `v${normalized}`;
}
