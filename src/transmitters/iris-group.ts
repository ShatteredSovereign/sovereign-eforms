/**
 * Group IRIS forms into Pub 5718 submissions: one issuer + one form type per submission.
 */
import { fail } from '../core/index.ts';
import type { FilingRecord, FormPayload } from '../domain/index.ts';
import { IRIS_FORM_TYPE_CD, MAX_SUBMISSION_RECORDS } from './iris-schema.ts';

/** One IRIS submission bucket (issuer + form type). */
export interface IrisSubmissionBucket {
  readonly payerId: string;
  readonly formType: FormPayload['formType'];
  readonly formTypeCd: string;
  readonly forms: FilingRecord[];
}

function bucketKey(payerId: string, formType: string): string {
  return `${payerId}\t${formType}`;
}

function collectBuckets(forms: readonly FilingRecord[]): Map<string, FilingRecord[]> {
  const buckets = new Map<string, FilingRecord[]>();
  for (const form of forms) {
    const key = bucketKey(form.payerId, form.payload.formType);
    const list = buckets.get(key) ?? [];
    list.push(form);
    buckets.set(key, list);
  }
  return buckets;
}

function emitBucket(list: FilingRecord[]): IrisSubmissionBucket {
  const sorted = [...list].sort((a, b) => a.id.localeCompare(b.id));
  if (sorted.length > MAX_SUBMISSION_RECORDS) {
    fail('INVALID_INPUT', `Submission exceeds IRIS 30,000-record limit (${sorted.length})`);
  }
  const first = sorted[0];
  if (first === undefined) fail('INVALID_INPUT', 'IRIS submission bucket is empty');
  const formTypeCd = IRIS_FORM_TYPE_CD.get(first.payload.formType);
  if (formTypeCd === undefined) fail('INVALID_INPUT', `Unsupported IRIS form type: ${first.payload.formType}`);
  return { payerId: first.payerId, formType: first.payload.formType, formTypeCd, forms: sorted };
}

/** Group forms by payer and form type, sorted for deterministic output. */
export function groupIrisSubmissions(forms: readonly FilingRecord[]): IrisSubmissionBucket[] {
  const buckets = collectBuckets(forms);
  return [...buckets.keys()].sort().map((key) => emitBucket(buckets.get(key) ?? []));
}
