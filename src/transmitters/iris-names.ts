/**
 * IRS PersonName / BusinessName sanitizers for IRIS schema patterns.
 * Pub 5718: PersonLastNm cannot contain apostrophes; strip rather than escape.
 */
import { fail, stripBidiAndControl } from '../core/index.ts';
import { xmlTag } from './iris-escape.ts';

const PERSON_NAME_MAX = 20;
const BUSINESS_NAME_MAX = 75;
const NAME_CONTROL_LEN = 4;

function collapseSpaces(raw: string): string {
  return stripBidiAndControl(raw).replaceAll(/\s+/g, ' ').trim();
}

/** Sanitize a person-name token to IRS PersonFirstNameType / PersonLastNameType. */
export function sanitizePersonNamePart(raw: string, label: string): string {
  const cleaned = collapseSpaces(raw).replaceAll(/[^A-Za-z\- ]/g, '').replaceAll(/\s+/g, ' ').trim();
  if (cleaned.length === 0) fail('INVALID_INPUT', `${label} is empty after IRS person-name sanitization`);
  return cleaned.slice(0, PERSON_NAME_MAX);
}

/** Sanitize a business name line to IRS BusinessNameLine1Type. */
export function sanitizeBusinessName(raw: string): string {
  const cleaned = collapseSpaces(raw).replaceAll(/[^A-Za-z0-9#\-()&' ]/g, '').replaceAll(/\s+/g, ' ').trim();
  if (cleaned.length === 0) fail('INVALID_INPUT', 'Business name is empty after IRS sanitization');
  return cleaned.slice(0, BUSINESS_NAME_MAX);
}

/** IRS business name control: first 4 chars, A-Z/0-9/hyphen/ampersand, no spaces. */
export function businessNameControl(raw: string): string {
  const compact = sanitizeBusinessName(raw).toUpperCase().replaceAll(/[^A-Z0-9\-&]/g, '');
  const control = compact.slice(0, NAME_CONTROL_LEN);
  if (control.length === 0) fail('INVALID_INPUT', 'Unable to derive BusinessNameControlTxt');
  return control;
}

/** IRS person name control: first 4 chars of last name, A-Z/hyphen/space. */
export function personNameControl(lastName: string): string {
  const compact = sanitizePersonNamePart(lastName, 'PersonLastNm').toUpperCase();
  return compact.slice(0, NAME_CONTROL_LEN);
}

interface SplitPersonName {
  readonly first: string;
  readonly last: string;
}

/** Split a stored legal name into IRS PersonFirstNm / PersonLastNm. */
export function splitPersonName(legalName: string): SplitPersonName {
  const parts = collapseSpaces(legalName).split(' ').filter((p) => p.length > 0);
  if (parts.length === 0) fail('INVALID_INPUT', 'Person legal name is required');
  if (parts.length === 1) {
    const only = sanitizePersonNamePart(parts[0] ?? '', 'PersonLastNm');
    return { first: only, last: only };
  }
  return {
    first: sanitizePersonNamePart(parts[0] ?? '', 'PersonFirstNm'),
    last: sanitizePersonNamePart(parts[parts.length - 1] ?? '', 'PersonLastNm'),
  };
}

/** Render IRS BusinessName with BusinessNameLine1Txt. */
export function renderBusinessName(legalName: string): string {
  return `<BusinessName>${xmlTag('BusinessNameLine1Txt', sanitizeBusinessName(legalName))}</BusinessName>`;
}

/** Render IRS PersonName with PersonFirstNm and PersonLastNm. */
export function renderPersonName(legalName: string): string {
  const split = splitPersonName(legalName);
  return `<PersonName>${xmlTag('PersonFirstNm', split.first)}${xmlTag('PersonLastNm', split.last)}</PersonName>`;
}
