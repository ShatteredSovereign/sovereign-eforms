# Changelog

All notable changes to `sovereign-eforms` are documented here.

The format is based on Keep a Changelog, and this project adheres to Semantic Versioning.

## [Unreleased]

### Features

- Effortless Setup: fail-closed `sovereign.entity-profile.v1` importer for shared `entity-profile.json` files, with symlink/realpath rejection, a 64 KiB size cap, prototype-pollution key rejection, unknown `schemaVersion` rejection, and EIN/TIN masking (`**-***XXXX` / `***-**-XXXX`) in every error, summary, and log.
- Canonical `sovereign.entity-profile.v1` reader/writer: `schema` / `entityName` / `dba` / `tin` aliases, `line1`/`postalCode` and string addresses, in-memory `entityType` normalization, additive unknown-field preservation, a 64 KiB size cap, atomic writes, and last-4 masking for EIN/TIN (`**-***XXXX`) plus state/payroll account numbers (`****XXXX`).
- Auto-fill of payer/employer metadata (`legalName`, `dbaName`, `ein`, `address`, `phone`, `email`) for 1099, W-2, 1096, and W-3 creation via `sef profile import <path>`, `--entity-profile <path>` on payer/import/preflight/export commands, and a loopback UI import panel plus `POST /api/entity-profile`.
- Detached loopback UI hardening: `sef ui --host` (default `127.0.0.1`, fail-closed rejection of non-loopback binds such as `0.0.0.0`), `--port`, and `--open` / `--no-open`. Browser launch uses `child_process.spawn` with `shell: false`, `detached: true`, `stdio: 'ignore'`, and `.unref()`, and only opens `http://127.0.0.1:<port>/` or `http://localhost:<port>/`. The UI process stays alive when launched detached without a TTY and does not exit on non-TTY stdin EOF.
- Recursive deep-walk masking for `sovereign.eforms.client-archive.v1` binders so nested 1099-NEC, 1099-MISC, W-2, IRIS, EFW2, payer, and recipient records never emit raw SSNs, EINs, TINs, bank routing or account numbers, or state employer account numbers.
- Fail-closed archive integrity verifier (`verifyClientEformsArchive` and `sef verify-client-archive`) that walks nested JSON for unmasked sensitive keys and secret patterns, then recomputes the manifest SHA-256.
- Exact `clientId` isolation for client-file queries, rollover carry-forward, and binder export. Repeat-rollover lookups require both file id and `clientId`. Unknown-client archive export fails closed with `NOT_FOUND`.
- Sovereign Suite Update Changelog and What's New helpers: Keep-a-Changelog parsing, multi-version `computeChangelogDelta`, user-initiated `sef check-update` notes from the local `CHANGELOG.md`, and dismissible first-launch `sef whats-new` state. Zero background phone-home. Vault path segments are refused.
- Embedded Infinite Systems LLC production Ed25519 license verification key, zero-config offline `sef license status|activate|deactivate`, PII-free `license-activation.json` persistence, and a loopback License & Updates panel with CSRF-protected `GET/POST/DELETE /api/license`. `--public-key-file` and `SOVEREIGN_LICENSE_PUBLIC_KEY` still override the embedded key for tests and air-gapped custom keys.

### Bug fixes

- Recipient import, Quick Jump, and tutorial dialogs keep Cancel/Import and other actions inside the visible window at 1024x768 and smaller sizes. The import form body scrolls independently so the two-column payer fields stay aligned.
- Import-dialog fields share one pair of column tracks, including the new-payer box. Calibration, business-profile, and license controls use the same control height and full content width.
- `sovereign.entity-profile.v1` import now accepts both canonical structured addresses (`line1`/`postalCode`, with `street`/`zip` aliases) and single-line US strings such as `128 Oliver St, Lake Charles, LA 70607`. Incomplete addresses fail with `ADDRESS_INVALID: expected street, city, 2-letter state, and 5-digit ZIP`.
- `sef export-iris` accepts `--tcc`, auto-fills transmitter phone from `contact.phone` / `phone` on the entity profile, and names every missing `--tcc`, `--phone`, or `--test` flag in one message.
- Canonical `sovereign.entity-profile.v1` files from `sovereign-accounting` (`taxIds.ein`, nested `address`, `contact.phone` / `contact.email`) now load as payer EIN, name, address, and contact details. Flat legacy payer JSON (`ein`, `name`, `street`, `zip`) remains accepted.
- Loopback UI CSRF checks accept Chrome `Origin: null` posts when `Sec-Fetch-Site: same-origin` or Referer matches the bound origin, alongside the CSRF token.
- Client binder export previously masked only top-level payer and recipient TINs and returned an empty archive for an unknown client.
- Named-client recipient lists previously pulled other-client recipients through shared filings. Untagged filings are no longer treated as belonging to a named client.
- Repeat rollover no longer carries inner records whose `clientId` does not match the requested client file, and a colliding file id owned by another client is never returned.
- Client-binder archive masking and verification now normalize sensitive keys (`account_number`, `acctNumber`, `acct_no`, `tax_id`, and related variants) and mask numeric TIN/bank values; the fail-closed verifier rejects any remaining unmasked string or numeric secret under those keys.
- Updating a client-bound payer or recipient without passing `clientId` now preserves the existing client link. An explicitly different `clientId` still fails closed.
- `engines.node` now accepts Node.js `>=22.12.0` so Node 22 LTS installs no longer emit `EBADENGINE`.
- `sef check-update` now prints a concise human-readable report (current version, latest version, update status, and changelog delta summary) by default. Structured JSON is emitted only when `--json` is passed.

### Tax-law updates

- No statutory rate or form-box changes in this unreleased set. TY2025 and TY2026 1099-NEC/MISC floors remain as previously documented (**CPA REVIEW ITEM**). Screen import still records every contractor payment as a form; TY2026 reportability, preflight, and IRIS export apply the $2,000 floor.

## [0.2.1] - 2026-12-27

- Release fix: the npm publish workflow now installs `libxml2-utils` (`xmllint`), matching CI, so the TY2026 XML schema validation test runs during publish.

## [0.2.0] - 2026-12-27

- Clean Alpha release. Includes structured and single-line entity-profile address support and the Wave 1-3 fresh-buyer fixes.

## [0.1.0] - 2026-12-26

### Features

- Initial release of `sovereign-eforms` (`sef` CLI + `sovereign.module.v1` bolt-in).
- Payer, recipient, and W-9 / TIN governance with EIN/SSN/ITIN validation, masking, and 24% IRC §3406 backup withholding flags.
- Tax Year 2025 and 2026 forms engine: 1099-NEC, 1099-MISC, 1099-INT, 1099-DIV, 1099-R, 1099-K, 1098, and W-2/W-3 with original/corrected/void lifecycle and hash-chained audit log.
- Fail-closed pre-filing gate, deterministic IRS IRIS XML exporter, and exact 512-byte SSA EFW2 exporter.
- Formula-injection-safe CSV importer and JSON bridge adapters for `sovereign-accounting` and `sovereign-payroll`.
- Loopback-only Web UI with Sovereign Crown emblem and X/Y mm calibrated Copy B / Copy 2 HTML print renderer.
- First-class client-file binding, year-over-year rollover, additive schema v2 migration, and masked per-client binder export.

### Bug fixes

- Filing-safety: unknown CLI flags and commands exit non-zero; CSV/JSON import rejects silent TIN/W-9/form-type coercion, missing required fields, and negative amounts.
- Local Web UI page title no longer duplicates the app name.

### Tax-law updates

- Spec C Suite 5 reportability: TY2025 $600 vs TY2026 $2,000 1099-NEC/MISC floors, backup-withholding override, 1099-MISC Box 10 remaining $600 in TY2026, and C/S-corp attorney/medical exceptions (**CPA REVIEW ITEM**).
- IRS Pub 5718 IRIS A2A XML year-pinned schema packages (TY2025 v3.1 / TY2026 v1.2) and ATS `SchemaVersionNum` 5.0.7 (**CPA REVIEW ITEM**).
- IRS SMF027: TestCd `T` requires a `000`-prefixed issuer TIN; production filings use TestCd `P`.
