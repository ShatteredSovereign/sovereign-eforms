/**
 * Typed error hierarchy for sovereign-eforms.
 */

export type EformsErrorCode =
  | 'INVALID_INPUT'
  | 'NOT_FOUND'
  | 'PREFLIGHT_BLOCKED'
  | 'TIN_INVALID'
  | 'ADDRESS_INVALID'
  | 'UNSUPPORTED_FORM_TYPE'
  | 'UNKNOWN_CLI_FLAG'
  | 'FS_SECURITY'
  | 'STORAGE_CORRUPT'
  | 'UNAUTHORIZED'
  | 'INVARIANT_VIOLATION'
  | 'VAULT_KEY_REQUIRED'
  | 'VAULT_KEY_INVALID'
  | 'VAULT_KEY_PERMISSIONS'
  | 'VAULT_DECRYPT_FAILED'
  | 'VAULT_KEY_LOCATION';

/** Structured error thrown across sovereign-eforms domain, transmitter, and storage layers. */
export class EformsError extends Error {
  public readonly code: EformsErrorCode;

  public constructor(code: EformsErrorCode, message: string) {
    super(message);
    this.name = 'EformsError';
    this.code = code;
  }
}

/** Throw a typed EformsError. */
export function fail(code: EformsErrorCode, message: string): never {
  throw new EformsError(code, message);
}
