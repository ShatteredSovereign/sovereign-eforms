/**
 * IRS USAddress / MailingAddressGrp renderers for IRIS A2A XML.
 * Foreign addresses fail closed; IRIS US filing requires USAddress.
 */
import { assertStateCode, assertUsZipCode, fail, stripBidiAndControl } from '../core/index.ts';
import { isForeignAddress, type PostalAddress } from '../domain/index.ts';
import { xmlTag } from './iris-escape.ts';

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
  return assertUsZipCode(raw, 'ZIPCd').replaceAll('-', '');
}

function sanitizeState(raw: string): string {
  return assertStateCode(raw, 'StateAbbreviationCd');
}

/** Render MailingAddressGrp/USAddress from a stored PostalAddress. */
export function renderUsMailingAddress(address: PostalAddress): string {
  if (isForeignAddress(address)) {
    fail('ADDRESS_INVALID', 'IRIS USAddress export requires a US mailing address');
  }
  return [
    '<MailingAddressGrp><USAddress>',
    xmlTag('AddressLine1Txt', sanitizeStreet(address.street)),
    xmlTag('CityNm', sanitizeCity(address.city)),
    xmlTag('StateAbbreviationCd', sanitizeState(address.state)),
    xmlTag('ZIPCd', sanitizeZip(address.zip)),
    '</USAddress></MailingAddressGrp>',
  ].join('');
}
