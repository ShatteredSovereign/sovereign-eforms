/**
 * FM-026 safe Map lookups. Never index untrusted keys on a plain object.
 */
import { fail } from '../core/index.ts';

const FORBIDDEN_KEYS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);

/** Reject prototype-pollution keys before any Map/object lookup. */
export function assertSafeLookupKey(key: string, label = 'key'): string {
  if (FORBIDDEN_KEYS.has(key)) {
    fail('INVALID_INPUT', `Forbidden ${label}: ${key}`);
  }
  return key;
}

/** Read a Map value after rejecting prototype-pollution keys. */
export function mapGet<T>(map: ReadonlyMap<string, T>, key: string, label = 'key'): T | undefined {
  return map.get(assertSafeLookupKey(key, label));
}

/** Require a Map value or fail closed. */
export function mapRequire<T>(map: ReadonlyMap<string, T>, key: string, label: string): T {
  const value = mapGet(map, key, label);
  if (value === undefined) fail('NOT_FOUND', `${label} not found: ${key}`);
  return value;
}
