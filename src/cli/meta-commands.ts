/**
 * Re-exports for CLI meta commands so the dispatcher stays within fan-out limits.
 */
export { checkForUpdate, cmdCheckUpdate } from './check-update.ts';
export { maybeEmitBuildAgeHint } from './update-notice.ts';
export { BILLING_HELP, SUPPORT_INFO_HELP, trySupportOrBillingCommand } from './support-info-cli.ts';
export { cmdWhatsNew } from './whats-new.ts';
