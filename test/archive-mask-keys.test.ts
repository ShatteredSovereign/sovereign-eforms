/**
 * Adversarial archive masking: normalized sensitive keys and numeric TIN/bank values.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { describe, it } from 'node:test';
import {
  isSensitiveArchiveKey,
  maskArchiveTree,
  verifyClientEformsArchive,
} from '../src/domain/index.ts';
import { EformsError } from '../src/core/index.ts';

const RAW_EIN = 812345678;
const RAW_SSN = 123456789;
const RAW_ACCOUNT = 123456789;
const KEY_VARIANTS = [
  'account_number',
  'bank_account_number',
  'acctNumber',
  'acct_no',
  'account_no',
  'routing_number',
  'bank_routing_number',
  'tax_id',
  'taxid',
  'EIN',
  'SSN',
  'TIN',
] as const;

function archiveBody(extra: Record<string, unknown>): Record<string, unknown> {
  return {
    contract: 'sovereign.eforms.client-archive.v1',
    clientId: 'c1',
    generatedAt: '2026-12-26T00:00:00.000Z',
    taxYears: [2025],
    payers: [{ tin: '**-***5678' }],
    recipients: [{ tin: '***-**-6789', accountNumber: '****6789' }],
    years: [],
    rollovers: [],
    ...extra,
  };
}

function signed(body: Record<string, unknown>): Record<string, unknown> {
  const sha256 = createHash('sha256').update(JSON.stringify(body)).digest('hex');
  return { ...body, sha256 };
}

describe('archive masker and verifier key normalization', () => {
  it('treats underscore, hyphen, and camelCase bank/TIN keys as sensitive', () => {
    for (const key of KEY_VARIANTS) {
      assert.equal(isSensitiveArchiveKey(key), true, key);
    }
    assert.equal(isSensitiveArchiveKey('legalName'), false);
  });

  it('masks string and numeric TIN/bank values under every key variant', () => {
    const raw: Record<string, unknown> = {
      tin: RAW_EIN,
      ssn: RAW_SSN,
      account_number: '000123456789',
      bank_account_number: RAW_ACCOUNT,
      acctNumber: '000123456789',
      acct_no: RAW_ACCOUNT,
      account_no: '000123456789',
      routing_number: 654321098,
      bank_routing_number: '021000021',
      tax_id: '81-2345678',
      taxid: RAW_EIN,
    };
    const masked = maskArchiveTree(raw) as Record<string, unknown>;
    const dumped = JSON.stringify(masked);
    for (const secret of ['812345678', '123456789', '000123456789', '654321098', '021000021', '81-2345678']) {
      assert.equal(dumped.includes(secret), false, `leaked ${secret}`);
    }
    for (const key of Object.keys(raw)) {
      assert.equal(typeof masked[key], 'string', key);
      assert.equal(String(masked[key]).includes('*'), true, key);
    }
  });

  it('fails closed when the verifier sees unmasked variant keys or numeric secrets', () => {
    assert.equal(verifyClientEformsArchive(signed(archiveBody({}))).ok, true);
    for (const key of ['account_number', 'bank_account_number', 'acctNumber', 'acct_no', 'account_no'] as const) {
      const leaked = archiveBody({ years: [{ payload: { [key]: '000123456789' } }] });
      assert.throws(() => verifyClientEformsArchive(signed(leaked)), EformsError);
    }
    const numericTin = archiveBody({ payers: [{ tin: RAW_EIN }] });
    assert.throws(() => verifyClientEformsArchive(signed(numericTin)), EformsError);
    const numericBank = archiveBody({ recipients: [{ account_number: RAW_ACCOUNT }] });
    assert.throws(() => verifyClientEformsArchive(signed(numericBank)), EformsError);
    const maskedOk = archiveBody({
      payers: [{ tax_id: '**-***5678' }],
      recipients: [{ acctNumber: '****6789', account_no: '****6789' }],
    });
    assert.equal(verifyClientEformsArchive(signed(maskedOk)).ok, true);
  });
});
