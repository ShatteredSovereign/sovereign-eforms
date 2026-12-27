/**
 * Recursive deep-walk masking for client-binder archive JSON.
 * Raw SSNs, EINs, TINs, bank numbers, and state employer accounts never leave masked.
 */
import { maskTin } from './tin.ts';
import type { TinType } from './types.ts';

const TIN_KEYS: ReadonlySet<string> = new Set([
  'tin', 'ssn', 'ein', 'itin', 'payertin', 'recipienttin', 'employeessn', 'issuertin', 'taxid',
]);
const BANK_KEYS: ReadonlySet<string> = new Set([
  'accountnumber', 'routingnumber', 'bankaccountnumber', 'bankroutingnumber', 'account',
  'acctnumber', 'acctno', 'accountno',
]);
const STATE_KEYS: ReadonlySet<string> = new Set([
  'stateemployerid', 'stateemployeraccountnumber', 'employeraccountnumber', 'stateaccountnumber',
]);
const LAST4 = 4;
const RAW_SSN = /\b\d{3}-\d{2}-\d{4}\b/;
const RAW_EIN = /\b\d{2}-\d{7}\b/;
const RAW_NINE = /\b\d{9}\b/;
const RAW_SSN_ALL = /\b\d{3}-\d{2}-\d{4}\b/g;
const RAW_EIN_ALL = /\b\d{2}-\d{7}\b/g;
const RAW_NINE_ALL = /\b\d{9}\b/g;

/** Lowercase a JSON key and strip `_` / `-` so account_number and acctNumber match. */
export function normalizeArchiveKey(key: string): string {
  return key.toLowerCase().replaceAll('_', '').replaceAll('-', '');
}

/** True when a JSON key holds a TIN, bank number, or state employer account. */
export function isSensitiveArchiveKey(key: string): boolean {
  const normalized = normalizeArchiveKey(key);
  return TIN_KEYS.has(normalized) || BANK_KEYS.has(normalized) || STATE_KEYS.has(normalized);
}

function digitsOnly(value: string): string {
  return value.replaceAll(/\D/g, '');
}

function maskLast4(value: string): string {
  const digits = digitsOnly(value);
  if (digits.length >= LAST4) return `****${digits.slice(-LAST4)}`;
  return '****';
}

function tinTypeForKey(key: string, value: string, tinType: TinType | undefined): TinType {
  if (tinType === 'EIN' || tinType === 'SSN' || tinType === 'ITIN') return tinType;
  const normalized = normalizeArchiveKey(key);
  if (normalized === 'ein' || normalized === 'payertin' || normalized === 'issuertin') return 'EIN';
  if (digitsOnly(value).startsWith('9')) return 'ITIN';
  return 'SSN';
}

function maskSensitiveString(key: string, value: string, tinType: TinType | undefined): string {
  if (TIN_KEYS.has(normalizeArchiveKey(key))) return maskTin(value, tinTypeForKey(key, value, tinType));
  return maskLast4(value);
}

function scrubRawPatterns(value: string): string {
  return value.replace(RAW_SSN_ALL, '***-**-****').replace(RAW_EIN_ALL, '**-*******').replace(RAW_NINE_ALL, '*********');
}

function objectTinType(value: Record<string, unknown>): TinType | undefined {
  const tinType = value['tinType'];
  if (tinType === 'EIN' || tinType === 'SSN' || tinType === 'ITIN') return tinType;
  return undefined;
}

function sensitiveText(value: unknown): string | undefined {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return undefined;
}

function maskLeaf(value: unknown, key: string | undefined, tinType: TinType | undefined): unknown {
  if (key !== undefined && isSensitiveArchiveKey(key)) {
    const text = sensitiveText(value);
    if (text !== undefined) return maskSensitiveString(key, text, tinType);
  }
  if (typeof value !== 'string') return value;
  return scrubRawPatterns(value);
}

function maskArray(value: readonly unknown[], key: string | undefined): unknown[] {
  return value.map((item) => maskArchiveTree(item, key));
}

function maskObject(value: Record<string, unknown>): Record<string, unknown> {
  const tinType = objectTinType(value);
  const out: Record<string, unknown> = {};
  for (const [childKey, child] of Object.entries(value)) {
    if (childKey === '__proto__' || childKey === 'constructor' || childKey === 'prototype') continue;
    out[childKey] = maskArchiveTree(child, childKey, tinType);
  }
  return out;
}

/** Recursively mask sensitive keys and raw TIN/bank patterns in archive JSON. */
export function maskArchiveTree(value: unknown, key?: string, tinType?: TinType): unknown {
  if (Array.isArray(value)) return maskArray(value, key);
  if (typeof value === 'object' && value !== null) return maskObject(value as Record<string, unknown>);
  return maskLeaf(value, key, tinType);
}

/** True when text still contains an unmasked SSN, EIN, or 9-digit TIN pattern. */
export function containsRawArchiveSecret(text: string): boolean {
  if (RAW_SSN.test(text) || RAW_EIN.test(text)) return true;
  return RAW_NINE.test(text);
}
