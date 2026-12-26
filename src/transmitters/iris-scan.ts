/**
 * Lightweight IRIS XML scanner used by the fail-closed structural validator.
 * Not a full XML DOM; rejects DTDs, illegal characters, and unescaped markup.
 */
import { hasIllegalXmlChars } from './iris-escape.ts';

const TAG_PATTERN = /<\/?([A-Za-z][A-Za-z0-9]*)\b[^>]*>/g;
const TEXT_PATTERN = /<([A-Za-z][A-Za-z0-9]*)\b[^>]*>([^<]*)<\/\1>/g;

/** One extracted simple element with text content. */
export interface XmlTextNode {
  readonly name: string;
  readonly value: string;
}

/** Scan outcome used by the Pub 5718 validator. */
export interface XmlScanResult {
  readonly wellFormed: boolean;
  readonly hasIllegalChars: boolean;
  readonly hasDoctype: boolean;
  readonly startTags: readonly string[];
  readonly textNodes: readonly XmlTextNode[];
  readonly rootOpen: string;
}

function countChar(raw: string, ch: string): number {
  let n = 0;
  for (const c of raw) if (c === ch) n += 1;
  return n;
}

function collectStartTags(xml: string): string[] {
  const startTags: string[] = [];
  TAG_PATTERN.lastIndex = 0;
  let match = TAG_PATTERN.exec(xml);
  while (match !== null) {
    if (!match[0].startsWith('</')) startTags.push(match[1] ?? '');
    match = TAG_PATTERN.exec(xml);
  }
  return startTags;
}

function collectTextNodes(xml: string): XmlTextNode[] {
  const textNodes: XmlTextNode[] = [];
  TEXT_PATTERN.lastIndex = 0;
  let text = TEXT_PATTERN.exec(xml);
  while (text !== null) {
    textNodes.push({ name: text[1] ?? '', value: text[2] ?? '' });
    text = TEXT_PATTERN.exec(xml);
  }
  return textNodes;
}

/** Scan IRIS XML for tags, text nodes, and hostile constructs. */
export function scanIrisXml(xml: string): XmlScanResult {
  const startTags = collectStartTags(xml);
  return {
    wellFormed: countChar(xml, '<') === countChar(xml, '>') && xml.includes('</IRTransmission>'),
    hasIllegalChars: hasIllegalXmlChars(xml),
    hasDoctype: /<!DOCTYPE|<!ENTITY/i.test(xml),
    startTags,
    textNodes: collectTextNodes(xml),
    rootOpen: startTags[0] ?? '',
  };
}

/** Return text values for a given element name, in document order. */
export function textValues(nodes: readonly XmlTextNode[], name: string): string[] {
  return nodes.filter((n) => n.name === name).map((n) => n.value);
}

/** Return the first text value for an element name. */
export function firstText(nodes: readonly XmlTextNode[], name: string): string | undefined {
  return nodes.find((n) => n.name === name)?.value;
}
