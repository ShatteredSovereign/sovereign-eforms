/**
 * IRIS XML escaping, illegal-character rejection, and XXE guards (FM-012).
 * Pub 5718 §3.2.3: escape &, apostrophe, <, "; collapse prohibited "--".
 */
import { fail, stripBidiAndControl } from '../core/index.ts';

const XML_CTRL_MAX = 0x1f;
const XML_CTRL_TAB = 0x09;
const XML_CTRL_LF = 0x0a;
const XML_CTRL_CR = 0x0d;
const C1_MIN = 0x7f;
const C1_MAX = 0x9f;
const XXE_PATTERN = /<!DOCTYPE|<!ENTITY|SYSTEM\s+|PUBLIC\s+/i;

function isIllegalXmlChar(code: number): boolean {
  if (code === XML_CTRL_TAB || code === XML_CTRL_LF || code === XML_CTRL_CR) return false;
  return code <= XML_CTRL_MAX || (code >= C1_MIN && code <= C1_MAX);
}

/** True when raw text contains XML 1.0 illegal control characters. */
export function hasIllegalXmlChars(raw: string): boolean {
  for (let i = 0; i < raw.length; i++) {
    if (isIllegalXmlChar(raw.charCodeAt(i))) return true;
  }
  return false;
}

/** Reject XXE / DTD payloads in supplied or generated XML (fail-closed). */
export function assertNoXmlInjection(raw: string, label = 'xml'): void {
  if (XXE_PATTERN.test(raw)) {
    fail('INVALID_INPUT', `${label} contains a prohibited DTD or entity declaration`);
  }
}

/**
 * Escape XML special characters after stripping bidi/control characters.
 * Double-dash is collapsed to a single hyphen (Pub 5718 Table 3-5).
 */
export function escapeXml(raw: string): string {
  const cleaned = stripBidiAndControl(raw).replaceAll('--', '-');
  return cleaned
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

/** Emit a simple XML element with escaped text content. */
export function xmlTag(name: string, value: string): string {
  return `<${name}>${escapeXml(value)}</${name}>`;
}

/** Emit a digit-boolean indicator element (`0` or `1`). */
export function xmlInd(name: string, on: boolean): string {
  return `<${name}>${on ? '1' : '0'}</${name}>`;
}
