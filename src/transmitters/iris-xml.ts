/**
 * Deterministic IRS IRIS A2A XML exporter aligned to Pub 5718 / TY2026 schema v1.2.
 * Fail-closed preflight, CF/SF indicators, SHA-256 manifest, and Form 1096 summary.
 * CPA REVIEW ITEM: live IRS ATS/XSD certification is still required before production filing.
 */
import { type TaxYear } from '../core/index.ts';
import { assertPreflightPassed, runPreflight, type EformsStore } from '../domain/index.ts';
import { assembleIrisXml } from './iris-assemble.ts';
import { finishIrisExport, type Form1096Summary, type IrisExportManifest } from './iris-finish.ts';
import type { IrisExportOptions } from './iris-options.ts';
import { prepareIrisExport } from './iris-prepare.ts';
import { resolveIrisOptions } from './iris-select.ts';

export type { IrisExportManifest };

/** Result of deterministic IRS IRIS XML export. */
export interface IrisExportResult {
  readonly xml: string;
  readonly manifest: IrisExportManifest;
  readonly form1096: Form1096Summary;
}

/** Export IRIS 1099/1098 returns to Pub 5718 A2A XML with manifest and Form 1096 summary. */
export function exportIrisXml(store: EformsStore, taxYear: TaxYear, options: IrisExportOptions = {}): IrisExportResult {
  const resolved = resolveIrisOptions(taxYear, options);
  if (resolved.transmissionTypeCd !== 'C') assertPreflightPassed(runPreflight(store, taxYear, 'iris'));
  const prepared = prepareIrisExport(store, taxYear, resolved);
  const xml = assembleIrisXml(prepared);
  const finished = finishIrisExport({
    xml,
    taxYear,
    resolved: prepared.resolved,
    utid: prepared.utid,
    forms: prepared.forms,
    payers: prepared.ctx.payers,
    cfsfStates: prepared.ctx.cfsfStates,
    skippedNonReportableCount: prepared.skippedNonReportableCount,
  });
  return { xml, manifest: finished.manifest, form1096: finished.form1096 };
}
