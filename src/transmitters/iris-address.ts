/**
 * IRS USAddress / MailingAddressGrp renderers for IRIS A2A XML.
 * Current store addresses are US-only; ForeignAddress is validator-supported.
 */
import { fail, stripBidiAndControl } from '../core/index.ts';
import type { PostalAddress } from '../domain/index.ts';
import { xmlTag } from './iris-escape.ts';
import { ZIP_PATTERN } from './iris-schema.ts';

const STREET_MAX = 35;
const CITY_MAX = 40;

function sanitizeStreet(raw: string): string {
  const cleaned = stripBidiAndControl(raw).replaceAll(/[^A-Za-z0-9\-/ ]/g, '').replaceAll(/\s+/g, ' ').trim();
  if (cleaned.length === 0 || !/^[A-Za-z0-9]/.test(cleaned)) {
    fail('INVALID_INPUT', 'AddressLine1Txt is empty or invalid after IRS sanitization');
  }
  return cleaned.slice(0, STREET_MAX);
}

function sanitizeCity(raw: string): string {
  const cleaned = stripBidiAndControl(raw).replaceAll(/[^A-Za-z ]/g, '').replaceAll(/\s+/g, ' ').trim();
  if (cleaned.length === 0) fail('INVALID_INPUT', 'CityNm is empty after IRS sanitization');
  return cleaned.slice(0, CITY_MAX);
}

function sanitizeZip(raw: string): string {
  const digits = stripBidiAndControl(raw).replaceAll(/\D/g, '');
  if (!ZIP_PATTERN.test(digits)) fail('INVALID_INPUT', 'ZIPCd must be 5, 9, or 12 digits');
  return digits;
}

function sanitizeState(raw: string): string {
  const st = stripBidiAndControl(raw).toUpperCase();
  if (!/^[A-Z]{2}$/.test(st)) fail('INVALID_INPUT', 'StateAbbreviationCd must be a 2-letter code');
  return st;
}

/** Render MailingAddressGrp/USAddress from a stored PostalAddress. */
export function renderUsMailingAddress(address: PostalAddress): string {
  return [
    '<MailingAddressGrp><USAddress>',
    xmlTag('AddressLine1Txt', sanitizeStreet(address.street)),
    xmlTag('CityNm', sanitizeCity(address.city)),
    xmlTag('StateAbbreviationCd', sanitizeState(address.state)),
    xmlTag('ZIPCd', sanitizeZip(address.zip)),
    '</USAddress></MailingAddressGrp>',
  ].join('');
}
