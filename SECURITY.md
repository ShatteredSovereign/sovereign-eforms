# Security Policy

## Reporting a Vulnerability

Please report security vulnerabilities privately via GitHub Security Advisories at:
https://github.com/ShatteredSovereign/sovereign-eforms/security/advisories/new

## Security Design

- 100% local execution, zero telemetry, zero external network calls.
- Local Web UI binds strictly to `127.0.0.1` and masks payer and recipient TINs to last-4 on dashboard and `/api/summary` responses.
- **Authenticated Encryption at Rest (`sovereign.vault.v1`):** `store.json` is encrypted with Node.js built-in `node:crypto` **AES-256-GCM** using fresh 12-byte random IVs, 16-byte authentication tags, and AAD bound to `sovereign-eforms:eforms-store:v1`, written atomically with `0o600` permissions.
  - **Key configuration priority:** explicit `vaultKey` option -> `SOVEREIGN_EFORMS_KEY` / `SOVEREIGN_VAULT_KEY` environment variable -> machine-local `0o600` `.vault.key` keyfile (32 random bytes, HKDF-SHA256 derived).
  - **Strict / production mode:** set `SOVEREIGN_VAULT_REQUIRE_KEY=1` (or `{ requireExplicitKey: true }`) so no local keyfile is created and missing keys fail closed with `VAULT_KEY_REQUIRED`.
  - **Legacy migration:** older plaintext `store.json` files are automatically migrated atomically to AES-256-GCM on load (or via `migrateStoreToEncrypted`).
- Path traversal containment, cross-platform symlink rejection, prototype-pollution-safe JSON parsing, atomic file writes, and CSV formula injection neutralization are enforced across all file operations.
