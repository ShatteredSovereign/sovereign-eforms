/**
 * Deterministic IRS IRIS XML & SSA EFW2 transmitters barrel export.
 */
export { escapeXml, renderIrisFormElement, type IrisFormRenderExtras } from './iris-forms.ts';
export { exportIrisXml, type IrisExportManifest, type IrisExportResult } from './iris-xml.ts';
export { validateIrisXml, assertIrisXmlValid, type IrisValidationReport } from './iris-validate.ts';
export { type IrisDiagnostic } from './iris-validate-rules.ts';
export { type Form1096Summary, type Form1096FormTotal } from './iris-1096.ts';
export { type IrisExportOptions, type IrisTransmissionTypeCd, type IrisTestCd, type IrisCorrectionKind } from './iris-options.ts';
export { IRIS_NS, IRIS_SCHEMA_PACKAGE, IRIS_SCHEMA_VERSION, irisSchemaPinForYear, type IrisSchemaPin } from './iris-schema.ts';
export {
  EFW2_RECORD_LENGTH,
  exportEfw2,
  type Efw2ExportManifest,
  type Efw2ExportResult,
} from './efw2.ts';
