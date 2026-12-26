/**
 * CF/SF election state codes and StateLocalTaxGrp blocks for IRIS records.
 * CFSFElectionStateCd is emitted in the record lead (schema order); this module
 * renders the trailing StateLocalTaxGrp only.
 */
import type { FilingRecord, PayerRecord } from '../domain/index.ts';
import { getCfsfStateNumericCode } from '../domain/index.ts';
import { xmlTag } from './iris-escape.ts';
import { amtTagIfPositive } from './iris-money.ts';

function formStateCode(form: FilingRecord): string | undefined {
  const payload = form.payload;
  return 'stateCode' in payload ? payload.stateCode : undefined;
}

function formStateTax(form: FilingRecord): number | undefined {
  const payload = form.payload;
  return 'stateTaxWithheldCents' in payload ? payload.stateTaxWithheldCents : undefined;
}

function formStateIncome(form: FilingRecord): number | undefined {
  const payload = form.payload;
  return 'stateIncomeCents' in payload ? payload.stateIncomeCents : undefined;
}

/** Two-letter CF/SF state when the payer participates and the state is in the IRS CF/SF program. */
export function cfsfElectionState(payer: PayerRecord, form: FilingRecord): string | undefined {
  if (!payer.cfsfEnabled) return undefined;
  const st = formStateCode(form);
  if (st === undefined) return undefined;
  return getCfsfStateNumericCode(st) !== undefined ? st.toUpperCase() : undefined;
}

function stateTaxGrp(form: FilingRecord): string {
  const tax = formStateTax(form);
  const income = formStateIncome(form);
  const inner = [
    tax !== undefined ? amtTagIfPositive('StateTaxWithheldAmt', tax) : '',
    income !== undefined ? amtTagIfPositive('StateIncomeAmt', income) : '',
  ].join('');
  return inner.length > 0 ? `<StateTaxGrp>${inner}</StateTaxGrp>` : '';
}

/** Render optional trailing StateLocalTaxGrp for a 1099 record. */
export function renderStateLocalTaxGrp(form: FilingRecord): string {
  const st = formStateCode(form);
  if (st === undefined) return '';
  return `<StateLocalTaxGrp>${xmlTag('StateAbbreviationCd', st.toUpperCase())}${stateTaxGrp(form)}</StateLocalTaxGrp>`;
}
