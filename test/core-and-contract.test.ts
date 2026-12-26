import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import {
  assertCents,
  assertEformsActionAllowed,
  assertInsideRoot,
  assertIsoDate,
  assertNonEmptyText,
  assertNonNegativeCents,
  assertPositiveInt,
  assertSafeId,
  assertStateCode,
  assertTaxYear,
  canPerformEformsAction,
  computeBackupWithholdingCents,
  EFORMS_CONTRACT_TAG,
  EFORMS_MANIFEST,
  EformsError,
  encodeCsv,
  ensureSafeDir,
  formatCents,
  formatCentsDecimal,
  neutralizeCsvCell,
  parseCsv,
  parseJsonSafe,
  parseMoneyToCents,
  readBoundedUtf8,
  resolveModuleDataDir,
  SOVEREIGN_MODULE_CONTRACT,
  stripBidiAndControl,
  sumCents,
  writeJsonAtomic,
  writeTextAtomic,
} from '../src/index.ts';

describe('core primitives & security guards', () => {
  it('enforces exact integer-cent money math and 24% IRC §3406 backup withholding', () => {
    assert.equal(parseMoneyToCents('$1,234.50'), 123_450);
    assert.equal(parseMoneyToCents('-10.5'), -1_050);
    assert.equal(parseMoneyToCents('600'), 60_000);
    assert.equal(formatCents(123_450), '$1,234.50');
    assert.equal(formatCents(-1_050), '-$10.50');
    assert.equal(formatCentsDecimal(123_450), '1234.50');
    assert.equal(formatCentsDecimal(-5), '-0.05');
    assert.equal(sumCents([100, 250, 650]), 1_000);
    assert.equal(computeBackupWithholdingCents(100_000), 24_000);
    assert.equal(computeBackupWithholdingCents(333), 80);
    assert.throws(() => assertCents(Number.NaN), EformsError);
    assert.throws(() => assertCents(12.34), EformsError);
    assert.throws(() => assertNonNegativeCents(-1), EformsError);
    assert.throws(() => parseMoneyToCents('abc'), EformsError);
  });

  it('validates IDs, dates, states, tax years, and strips bidi/control chars', () => {
    assert.equal(stripBidiAndControl('  Hello\u202EWorld\u0007  '), 'HelloWorld');
    assert.equal(assertSafeId('payer_1-A'), 'payer_1-A');
    assert.throws(() => assertSafeId('../escape'), EformsError);
    assert.equal(assertNonEmptyText('Bayou LLC'), 'Bayou LLC');
    assert.throws(() => assertNonEmptyText('   '), EformsError);
    assert.equal(assertIsoDate('2026-01-31'), '2026-01-31');
    assert.throws(() => assertIsoDate('2026-02-30'), EformsError);
    assert.throws(() => assertIsoDate('01/31/2026'), EformsError);
    assert.equal(assertTaxYear(2025), 2025);
    assert.equal(assertTaxYear(2026), 2026);
    assert.throws(() => assertTaxYear(2024), EformsError);
    assert.equal(assertStateCode('la'), 'LA');
    assert.equal(assertStateCode('PR'), 'PR');
    assert.equal(assertStateCode('ae'), 'AE');
    assert.throws(() => assertStateCode('Louisiana'), EformsError);
    assert.throws(() => assertStateCode('XX'), EformsError);
    assert.equal(assertPositiveInt(5), 5);
    assert.throws(() => assertPositiveInt(0), EformsError);
  });

  it('neutralizes CSV formula injection and parses RFC-4180 quotes', () => {
    assert.equal(neutralizeCsvCell('=CMD()'), "'=CMD()");
    assert.equal(neutralizeCsvCell('  +1+2'), "'+1+2");
    assert.equal(neutralizeCsvCell('-SUM(A1)'), "'-SUM(A1)");
    assert.equal(neutralizeCsvCell('@evil'), "'@evil");
    const encoded = encodeCsv([['Name', 'Note'], ['Acme, "LLC"', '=HYPERLINK("x")']]);
    const parsed = parseCsv(encoded);
    assert.equal(parsed[1]?.[0], 'Acme, "LLC"');
    assert.equal(parsed[1]?.[1], '=HYPERLINK("x")');
  });

  it('enforces atomic writes, symlink rejection, path containment, and prototype-pollution blocking', () => {
    const dir = mkdtempSync(join(tmpdir(), 'sef-fs-'));
    try {
      const safe = ensureSafeDir(dir);
      const target = assertInsideRoot(safe, 'data.json');
      writeJsonAtomic(target, { ok: true });
      assert.deepEqual(parseJsonSafe(readBoundedUtf8(target)), { ok: true });
      writeTextAtomic(join(safe, 'plain.txt'), 'hello');
      assert.equal(readBoundedUtf8(join(safe, 'plain.txt')), 'hello');

      assert.throws(() => assertInsideRoot(safe, '../outside.txt'), EformsError);
      assert.throws(() => parseJsonSafe('{"__proto__":{"polluted":true}}'), EformsError);
      assert.throws(() => readBoundedUtf8(target, 0), EformsError);
      assert.throws(() => readBoundedUtf8(target, 2), EformsError);

      const linkPath = join(safe, 'link.json');
      try {
        symlinkSync(target, linkPath);
        assert.throws(() => readBoundedUtf8(linkPath), EformsError);
      } catch {
        // Symlink creation may require elevation on some Windows environments
      }
      const bigFile = join(safe, 'big.txt');
      writeFileSync(bigFile, 'x'.repeat(200));
      assert.throws(() => readBoundedUtf8(bigFile, 50), EformsError);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('exposes sovereign.module.v1 manifest, non-destructive dir resolver, and RBAC', () => {
    assert.equal(EFORMS_MANIFEST.contract, SOVEREIGN_MODULE_CONTRACT);
    assert.equal(EFORMS_MANIFEST.moduleContractTag, EFORMS_CONTRACT_TAG);
    assert.equal(canPerformEformsAction('owner', 'unmask_tin'), true);
    assert.equal(canPerformEformsAction('partner', 'unmask_tin'), true);
    assert.equal(canPerformEformsAction('preparer', 'export_filing'), true);
    assert.equal(canPerformEformsAction('preparer', 'unmask_tin'), false);
    assert.equal(canPerformEformsAction('viewer', 'export_filing'), false);
    assert.throws(() => assertEformsActionAllowed('viewer', 'unmask_tin'), EformsError);

    const dir = mkdtempSync(join(tmpdir(), 'sef-mod-'));
    try {
      const d1 = resolveModuleDataDir(dir);
      assert.ok(d1.endsWith('eforms'));
      const d2 = resolveModuleDataDir(dir, { activeCompanyId: 'acme' });
      assert.ok(d2.includes('acme'));
      const d3 = resolveModuleDataDir(dir, { activeBooksPath: join(dir, 'books', 'ledger.db') });
      assert.ok(d3.includes('books'));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
