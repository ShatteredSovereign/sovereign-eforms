/**
 * IssuerDetail, RecipientDetail, and TransmitterGrp builders (TY2026 IRIS XSD).
 * TINSubmittedTypeCd maps EIN->BUSINESS_TIN and SSN/ITIN/ATIN->INDIVIDUAL_TIN.
 */
import { fail } from '../core/index.ts';
import {
  normalizeTinDigits,
  type PayerRecord,
  type RecipientRecord,
  type TinType,
} from '../domain/index.ts';
import { renderUsMailingAddress } from './iris-address.ts';
import { xmlInd, xmlTag } from './iris-escape.ts';
import {
  businessNameControl,
  personNameControl,
  renderBusinessName,
  renderPersonName,
  splitPersonName,
} from './iris-names.ts';
import { PHONE_PATTERN, TIN_DIGITS_PATTERN } from './iris-schema.ts';

/** Map domain TIN types onto IRS TINSubmittedTypeCd. CPA REVIEW ITEM. */
export function tinSubmittedTypeCd(tinType: TinType | 'ATIN'): 'BUSINESS_TIN' | 'INDIVIDUAL_TIN' {
  return tinType === 'EIN' ? 'BUSINESS_TIN' : 'INDIVIDUAL_TIN';
}

function assertTinDigits(tin: string, label: string): string {
  const digits = normalizeTinDigits(tin);
  if (!TIN_DIGITS_PATTERN.test(digits)) fail('TIN_INVALID', `${label} must be 9 digits`);
  return digits;
}

function isBusinessTin(tinType: TinType): boolean {
  return tinType === 'EIN';
}

function nameBlock(legalName: string, tinType: TinType): string {
  if (isBusinessTin(tinType)) {
    return `${xmlTag('BusinessNameControlTxt', businessNameControl(legalName))}${renderBusinessName(legalName)}`;
  }
  const split = splitPersonName(legalName);
  return `${xmlTag('PersonNameControlTxt', personNameControl(split.last))}${renderPersonName(legalName)}`;
}

/** Digits-only phone for ContactPhoneNumberType; fail closed when missing. */
export function normalizePhoneDigits(raw: string | undefined, label: string): string {
  const digits = (raw ?? '').replaceAll(/\D/g, '');
  if (!PHONE_PATTERN.test(digits)) {
    fail('INVALID_INPUT', `${label} must contain 10 to 30 digits for IRIS ContactPhoneNum`);
  }
  return digits;
}

/** Render IssuerDetail for IRSubmission1Header. */
export function renderIssuerDetail(payer: PayerRecord): string {
  const phone = payer.phone !== undefined ? xmlTag('PhoneNum', normalizePhoneDigits(payer.phone, 'payer.phone')) : '';
  return [
    '<IssuerDetail>',
    xmlInd('ForeignEntityInd', false),
    xmlTag('TIN', assertTinDigits(payer.tin, 'Issuer TIN')),
    xmlTag('TINSubmittedTypeCd', 'BUSINESS_TIN'),
    nameBlock(payer.legalName, 'EIN'),
    renderUsMailingAddress(payer.address),
    phone,
    '</IssuerDetail>',
  ].join('');
}

/** Render RecipientDetail for a form record. */
export function renderRecipientDetail(rec: RecipientRecord): string {
  return [
    '<RecipientDetail>',
    xmlTag('TIN', assertTinDigits(rec.tin, 'Recipient TIN')),
    xmlTag('TINSubmittedTypeCd', tinSubmittedTypeCd(rec.tinType)),
    nameBlock(rec.legalName, rec.tinType),
    renderUsMailingAddress(rec.address),
    '</RecipientDetail>',
  ].join('');
}

/** Render TransmitterGrp from the transmitting payer (issuer-as-transmitter). */
export function renderTransmitterGrp(payer: PayerRecord, tcc: string, phone: string): string {
  const contact = sanitizeContactPerson(payer.legalName);
  return [
    '<TransmitterGrp>',
    xmlTag('TIN', assertTinDigits(payer.tin, 'Transmitter TIN')),
    xmlTag('TINSubmittedTypeCd', 'BUSINESS_TIN'),
    xmlTag('TransmitterControlCd', tcc),
    xmlInd('ForeignEntityInd', false),
    renderBusinessName(payer.legalName),
    `<CompanyGrp>${renderBusinessName(payer.legalName)}${renderUsMailingAddress(payer.address)}</CompanyGrp>`,
    `<ContactNameGrp>${xmlTag('PersonNm', contact)}</ContactNameGrp>`,
    xmlTag('ContactPhoneNum', phone),
    '</TransmitterGrp>',
  ].join('');
}

function sanitizeContactPerson(legalName: string): string {
  const cleaned = legalName.replaceAll(/[^A-Za-z0-9'\- ]/g, '').replaceAll(/\s+/g, ' ').trim();
  if (cleaned.length === 0) fail('INVALID_INPUT', 'Contact PersonNm is empty after sanitization');
  return cleaned.slice(0, 35);
}
