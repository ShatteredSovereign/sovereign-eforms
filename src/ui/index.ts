/**
 * Sovereign eForms local Web UI barrel export.
 */
export { escapeHtml, renderSovereignCrownSvg, SOVEREIGN_PALETTE } from './brand.ts';
export { renderRecipientCopyHtml, type RecipientCopyOptions } from './recipient-copy.ts';
export { renderDashboardHtml } from './render.ts';
export { startEformsServer, type EformsServerOptions } from './server.ts';
export { renderLicensePanelHtml, type DashboardLicenseView } from './license-panel.ts';
export { browserLaunchPlan, openLoopbackBrowser, type BrowserLaunchPlan, type BrowserSpawn } from './browser-open.ts';
export {
  assertLoopbackHost,
  assertLoopbackOpenUrl,
  assertUiPort,
  DEFAULT_LOOPBACK_HOST,
  loopbackUrl,
} from './loopback.ts';
export { renderEntityProfilePanel } from './entity-profile-panel.ts';
