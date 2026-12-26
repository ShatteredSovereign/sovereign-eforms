/**
 * Recursive deep-walk masking for client-binder archive JSON.
 * Raw SSNs, EINs, TINs, bank numbers, and state employer accounts never leave masked.
 */
import { maskTin } from './tin.ts';
import type { TinType } from './types.ts';

const TIN_KEYS: ReadonlySet<string> = new Set([
  'tin', 'ssn', 'ein', 'itin', 'payerTin', 'recipientTin', 'employeeSsn', 'issuerTin',
]);
const BANK_KEYS: ReadonlySet<string> = new Set([
  'accountNumber', 'routingNumber', 'bankAccountNumber', 'bankRoutingNumber', 'account',
]);
const STATE_KEYS: ReadonlySet<string> = new Set([
  'stateEmployerId', 'stateEmployerAccountNumber', 'employerAccountNumber', 'stateAccountNumber',
]);
const LAST4 = 4;
const RAW_SSN = /\b\d{3}-\d{2}-\d{4}\b/;
const RAW_EIN = /\b\d{2}-\d{7}\b/;
const RAW_NINE = /\b\d{9}\b/;
const RAW_SSN_ALL = /\b\d{3}-\d{2}-\d{4}\b/g;
const RAW_EIN_ALL = /\b\d{2}-\d{7}\b/g;
const RAW_NINE_ALL = /\b\d{9}\b/g;

/** True when a JSON key holds a TIN, bank number, or state employer account. */
export function isSensitiveArchiveKey(key: string): boolean {
  return TIN_KEYS.has(key) || BANK_KEYS.has(key) || STATE_KEYS.has(key);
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
  if (key === 'ein' || key === 'payerTin' || key === 'issuerTin') return 'EIN';
  if (digitsOnly(value).startsWith('9')) return 'ITIN';
  return 'SSN';
}

function maskSensitiveString(key: string, value: string, tinType: TinType | undefined): string {
  if (TIN_KEYS.has(key)) return maskTin(value, tinTypeForKey(key, value, tinType));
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

function maskLeaf(value: unknown, key: string | undefined, tinType: TinType | undefined): unknown {
  if (typeof value !== 'string') return value;
  if (key !== undefined && isSensitiveArchiveKey(key)) return maskSensitiveString(key, value, tinType);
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
