/**
 * sovereign.module.v1 contract barrel export.
 */
export {
  EFORMS_CONTRACT_TAG,
  SOVEREIGN_MODULE_CONTRACT,
  type EformsAction,
  type EformsRole,
  type ModuleManifest,
  type SuiteContextState,
} from './types.ts';
export { EFORMS_MANIFEST, resolveModuleDataDir } from './manifest.ts';
export { assertEformsActionAllowed, canPerformEformsAction } from './rbac.ts';
