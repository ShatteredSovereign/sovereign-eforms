/**
 * Tax Year 2025 & 2026 statutory thresholds, wage bases, and Combined Federal/State Filing (CF/SF) rules.
 */
import type { TaxYear } from '../core/index.ts';

/** Statutory rules for a given tax year (all money values in integer cents). */
export interface TaxYearRuleSet {
  readonly taxYear: TaxYear;
  readonly necDefaultThresholdCents: number;
  readonly miscGeneralThresholdCents: number;
  readonly miscRoyaltyThresholdCents: number;
  readonly miscMedicalThresholdCents: number;
  readonly miscAttorneyGrossProceedsThresholdCents: number;
  readonly intDivThresholdCents: number;
  readonly form1098ThresholdCents: number;
  readonly socialSecurityWageBaseCents: number;
  readonly socialSecurityRateBps: number;
  readonly medicareRateBps: number;
  readonly additionalMedicareThresholdCents: number;
  readonly additionalMedicareRateBps: number;
}

const TAX_YEAR_RULES: ReadonlyMap<TaxYear, TaxYearRuleSet> = new Map([
  [
    2025,
    {
      taxYear: 2025,
      necDefaultThresholdCents: 60_000,
      miscGeneralThresholdCents: 60_000,
      miscRoyaltyThresholdCents: 1_000,
      miscMedicalThresholdCents: 60_000,
      miscAttorneyGrossProceedsThresholdCents: 60_000,
      intDivThresholdCents: 1_000,
      form1098ThresholdCents: 60_000,
      socialSecurityWageBaseCents: 17_610_000,
      socialSecurityRateBps: 620,
      medicareRateBps: 145,
      additionalMedicareThresholdCents: 20_000_000,
      additionalMedicareRateBps: 90,
    },
  ],
  [
    2026,
    {
      taxYear: 2026,
      necDefaultThresholdCents: 200_000,
      miscGeneralThresholdCents: 200_000,
      miscRoyaltyThresholdCents: 1_000,
      miscMedicalThresholdCents: 200_000,
      miscAttorneyGrossProceedsThresholdCents: 60_000,
      intDivThresholdCents: 1_000,
      form1098ThresholdCents: 60_000,
      socialSecurityWageBaseCents: 18_450_000,
      socialSecurityRateBps: 620,
      medicareRateBps: 145,
      additionalMedicareThresholdCents: 20_000_000,
      additionalMedicareRateBps: 90,
    },
  ],
]);

/** IRS Combined Federal/State Filing (CF/SF) numeric codes mapped by 2-letter state abbreviation. */
export const CFSF_STATE_CODES: ReadonlyMap<string, string> = new Map([
  ['AL', '01'], ['AZ', '04'], ['AR', '05'], ['CA', '06'], ['CO', '08'],
  ['CT', '09'], ['DE', '10'], ['DC', '11'], ['GA', '13'], ['HI', '15'],
  ['ID', '16'], ['IN', '18'], ['KS', '20'], ['LA', '22'], ['ME', '23'],
  ['MD', '24'], ['MA', '25'], ['MI', '26'], ['MN', '27'], ['MS', '28'],
  ['MO', '29'], ['MT', '30'], ['NE', '31'], ['NJ', '34'], ['NM', '35'],
  ['NC', '37'], ['ND', '38'], ['OH', '39'], ['OK', '40'], ['PA', '42'],
  ['SC', '45'], ['WI', '55'],
]);

/** Return the statutory rule set for Tax Year 2025 or 2026. */
export function getTaxYearRules(taxYear: TaxYear): TaxYearRuleSet {
  const rules = TAX_YEAR_RULES.get(taxYear);
  if (rules === undefined) {
    throw new Error(`Unsupported tax year: ${taxYear}`);
  }
  return rules;
}

/** Resolve effective 1099-NEC reporting threshold in cents (supports per-store override). */
export function resolveNecThresholdCents(taxYear: TaxYear, overrideCents?: number): number {
  if (overrideCents !== undefined && Number.isSafeInteger(overrideCents) && overrideCents >= 0) {
    return overrideCents;
  }
  return getTaxYearRules(taxYear).necDefaultThresholdCents;
}

/** Return the 2-digit IRS/SSA numeric state code for a CF/SF participating state, or undefined. */
export function getCfsfStateNumericCode(stateCode: string | undefined): string | undefined {
  if (stateCode === undefined) return undefined;
  return CFSF_STATE_CODES.get(stateCode.toUpperCase());
}
