# Changelog

## Unreleased

- First-class client-file binding: optional `clientId` / `engagementId` on payers and filings, optional `clientId` on recipients, automatic filing inheritance from the payer, fail-closed conflict rejection, and client-scoped queries (`listClientFilings`, `listClientYears`).
- Year-over-year client rollover (`rolloverClientYear` and `sef rollover`) carries party identity into the next tax year without mutating prior-year forms, records provenance, and is idempotent.
- Additive store schema migration from `schemaVersion` 1 to 2, preserving prior-year forms and unknown `FilingRecord.payload` keys across annual IRS form-box updates.
- Masked per-client YoY binder export (`exportClientEformsArchive` and `sef export-client-archive`) with W-3 / 1096 control totals, rollover provenance, and SHA-256 checksums.
- Strict payer/recipient identity validation: USPS state/territory/military codes, US ZIP/ZIP+4, foreign addresses with ISO country codes, canonical TIN format/type checks, and fail-closed unknown form types.
- Filing-safety: unknown CLI flags and commands exit non-zero; CSV/JSON import rejects silent TIN/W-9/form-type coercion, missing required fields, and negative amounts.
- Persist recipient `entityType` and 1099-NEC `paymentCategory` so C/S-corp reportability exemptions apply to stored records.
- IRIS XML export excludes non-reportable 1099-NEC/MISC forms by default and reports `skippedNonReportableCount`; `includeNonReportable: true` force-includes them.
- IRS SMF027: TestCd `T` requires a `000`-prefixed issuer TIN; production filings use TestCd `P`.
- IRS Pub 5718 IRIS A2A XML: replaced custom tags with the official `IRTransmission` envelope, year-pinned schema packages (TY2025 v3.1 / TY2026 v1.2) and ATS `SchemaVersionNum` 5.0.7, Original/Correction/Replacement packaging, Form 1096 control sheet, and a fail-closed structural validator. Local checks are not live IRS ATS/XSD certification (**CPA REVIEW ITEM**).
- Spec C Suite 5 reportability: TY2025 $600 vs TY2026 $2,000 1099-NEC/MISC floors, backup-withholding override, 1099-MISC Box 10 remaining $600 in TY2026, and C/S-corp attorney/medical exceptions (**CPA REVIEW ITEM**).
- Local Web UI page title no longer duplicates the app name: it renders `<title>Sovereign eForms</title>` when no payer is selected, and `<title><Payer Name> — Sovereign eForms</title>` when a payer is selected (the only stored payer, or an explicit `?payerId=` selection). Payer names are HTML-escaped.
- Zero-PII Support Info: `support-info [--json] [--license-file <path> --public-key-file <path>]` prints app, exact package version, short build SHA, tax/rules pack version, entitlement tier, license type, entitled-through date, and OS/arch/Node only. The local Web UI gains a collapsed **Support Info** panel with **Copy Support Info** and an `mailto:support@infinitesystems.org` link carrying only that header. No telemetry, no network calls.
- Offline Ed25519 license entitlement support (`src/support/licensing.ts`): verifies `SOV1.<payload>.<signature>` keys and reads `license_type`, `entitled_through`, and `snapshot_branch`; `isVersionEntitled(releaseDate, releaseSemver, entitlement)` allows releases dated on or before `entitled_through` plus critical patches on the same `major.minor` branch. The account email inside a signed key is never copied into Support Info.
- Flagship Design System upgrade for the loopback-only Web UI: Crisp Paper-Light theme toggle alongside the Dark Obsidian default (persisted in `localStorage`, applied before first paint), `tabular-nums`, `Ctrl+K` / `Cmd+K` quick-jump palette, and a persistent **Replay Tutorial** button.
- Replayable interactive onboarding tutorial covering W-9/TIN preflight, 1099-NEC/W-2 batch entry, fail-closed preflight, IRS IRIS XML and 512-byte SSA EFW2 export, and X/Y mm printer calibration.
- New dashboard panels: 1099/1098/W-2 batch review table with per-form Copy B links (capped at 50 rows with an explicit truncation note) and a Printer Calibration panel that opens a recipient copy with validated X/Y mm offsets (clamped to ±50 mm). TINs remain masked.

## 0.1.0 - 2026-12-26

- Initial release of `sovereign-eforms` (`sef` CLI + `sovereign.module.v1` bolt-in).
- Payer, recipient, and W-9 / TIN governance with EIN/SSN/ITIN validation, masking, and 24% IRC §3406 backup withholding flags.
- Tax Year 2025 & 2026 forms engine: 1099-NEC, 1099-MISC, 1099-INT, 1099-DIV, 1099-R, 1099-K, 1098, and W-2/W-3 with original/corrected/void lifecycle and hash-chained audit log.
- Fail-closed pre-filing gate, deterministic IRS IRIS XML exporter (with CF/SF indicators & SHA-256 manifest), and exact 512-byte SSA EFW2 exporter (`RA`, `RE`, `RW`, `RS`, `RT`, `RF`).
- Formula-injection-safe CSV importer and JSON bridge adapters for `sovereign-accounting` and `sovereign-payroll`.
- Loopback-only dark-obsidian Web UI with 4-pointed Sovereign Crown SVG emblem and X/Y mm calibrated Copy B / Copy 2 HTML print renderer.
