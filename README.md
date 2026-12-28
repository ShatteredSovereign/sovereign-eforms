# sovereign-eforms

Standalone local-first **1099 / 1098 / W-2 / W-3 information returns**, **W-9 & TIN governance**, **IRS IRIS XML**, and **SSA EFW2** engine with `sovereign.module.v1` (`sovereign.eforms.v1`) bolt-in for `sovereign-accounting`. Built with **Grok Build** (zero runtime dependencies, zero telemetry).

## Part of Infinite Systems

This repository is the public, source-available source for Sovereign eForms, a desktop-first eForms module from Infinite Systems. The installed edition prepares information returns on your computer. Optional assistance uses **BYOK AI**: you bring your own API key for a major provider.

- [Desktop product page](https://infinitesystems.org/products/eforms)
- [Live interactive browser sandbox (no signup required)](https://infinitesystems.org/demo/eforms)
- [Full CPA workflow sandbox](https://infinitesystems.org/demo/cpa-workflow)
- [Scale x Module pricing](https://infinitesystems.org/pricing)
- [Companion open-source packages](https://infinitesystems.org/open-source)

## Features

- **Payer, Recipient & W-9 / TIN Governance**: Exact integer-cent arithmetic, strict EIN/SSN/ITIN format validation + automatic masking (`***-**-1234` / `**-***8133`), W-9 status tracking (`verified | pending | missing | tin_mismatch`), and **24% IRC §3406 Backup Withholding** flags.
- **Tax Year 2025 & 2026 Forms Engine**: Typed support for **1099-NEC** (configurable per-year threshold including 2026 OBBBA default), **1099-MISC** (Box 10 attorney gross proceeds stays **$600** in TY2026; **CPA REVIEW ITEM**), **1099-INT**, **1099-DIV**, **1099-R**, **1099-K**, **1098**, and **W-2 / W-3** (Social Security wage base, Medicare & Additional Medicare checks, Box 12 codes, State wages including Louisiana). Original, Corrected, and Void lifecycle with SHA-256 hash-chained audit log. C/S-corp general payments are exempt; attorney fees, attorney gross proceeds, and medical payments remain reportable (**CPA REVIEW ITEM**).
- **Fail-Closed Pre-Filing Gate**: Blocks IRS IRIS XML and SSA EFW2 export if any payer EIN, IRIS TCC, legal name, or recipient TIN is missing or invalid.
- **Deterministic Transmitters**:
  - **IRS IRIS XML** (`exportIrisXml`): Pub 5718 A2A envelope (`IRTransmission` / `IRTransmissionManifest` / `IRSubmission1Grp`) in namespace `urn:us:gov:treasury:irs:ir`, official `Form1099*Detail` / `Form1098Detail` records, CF/SF state blocks, Original/Correction/Replacement packaging, SHA-256 manifest, and a masked Form 1096 control sheet. Schema packages are pinned per filing year: TY2025 `2025v3.1`, TY2026 `2026v1.2`, with ATS `SchemaVersionNum` `5.0.7` (**CPA REVIEW ITEM**).
  - **SSA EFW2** (`exportEfw2`): Exact 512-byte fixed-width records (`RA`, `RE`, `RW`, `RS`, `RT`, `RF`) verified for 512-char line length and balanced W-3 totals.
- **Importers & Sovereign Suite Bridges**: Formula-injection-safe CSV import for QuickBooks/Sage exports, plus direct JSON bridge adapters for `sovereign-accounting` AP vendors and `sovereign-payroll` W-2 summaries.
- **Effortless Setup**: Shared `entity-profile.json` (`sovereign.entity-profile.v1`) reader/writer auto-fills payer/employer metadata for 1099, W-2, 1096, and W-3 creation. Canonical accounting files (`taxIds.ein`, `legalName`/`dbaName`, nested `address`, `contact.phone`/`contact.email`) load alongside flat legacy payer JSON (`ein`, `name`, `street`, `zip`). Canonical `line1`/`postalCode` addresses, single-line US strings (`128 Oliver St, Lake Charles, LA 70607`), legacy `street`/`zip` aliases, and additive unknown keys round-trip unchanged. The reader is fail-closed (symlink, 64 KiB size, prototype-pollution, and schema checks) and always masks EIN/TIN values (`**-***XXXX`) and state/payroll account numbers (`****XXXX`) in errors and logs.
- **Client-File Binding, YoY Rollover & Binder Export**: Optional `clientId` links payers, recipients, and filings to a client folder. Named-client queries, rollover, and binder export use exact `clientId` isolation, including file-id plus `clientId` lookups. `sef rollover` carries party identity into the next tax year without rewriting prior-year forms. Store schema v2 auto-migrates v1 files and keeps unknown form-box keys. `sef export-client-archive` writes a recursively masked, SHA-256-checked client binder; `sef verify-client-archive` fails closed on unmasked TINs, bank numbers, or checksum mismatch. Unknown clients return `NOT_FOUND`.
- **Standalone CLI (`sef`) & Loopback-Only Flagship Web UI**: `127.0.0.1` server (`sef ui --host --port --open/--no-open`) with the 4-pointed Sovereign Crown emblem, Dark Obsidian default + Crisp Paper-Light toggle (`localStorage`), `Ctrl+K` quick jump, a persistent **Replay Tutorial** button with an interactive onboarding tour, an entity-profile import panel, a 1099/W-2 batch review table, a printer calibration panel, W-9 governance board, preflight panel, 1-click export links, and X/Y mm printer-calibrated Copy B / Copy 2 HTML rendering.
- **Offline License Activation**: Infinite Systems LLC production Ed25519 public key is embedded. Buyers run `sef license activate <SOV1-key>` or paste the key into the local License & Updates panel. Verification is offline, stores only the signed token plus non-PII claims, and never phones home. Override with `--public-key-file` or `SOVEREIGN_LICENSE_PUBLIC_KEY` for tests and air-gapped custom keys.

> **Source-Available for public code audit, math verification, and non-commercial evaluation.** This repository is part of Sovereign Suite, which is commercial software, not a free MIT npm package. For production or commercial use, get the official Sovereign Suite desktop installer and a license at https://infinitesystems.org.

## Quick Start

```bash
npm install
npm run verify
```

```bash
sef init --data-dir ./my-firm --year 2026
sef profile import ./entity-profile.json --data-dir ./my-firm
sef payer --data-dir ./my-firm --id p1 --entity-profile ./entity-profile.json --tcc A1B2C
sef ui --data-dir ./my-firm --host 127.0.0.1 --port 8787 --no-open
sef import-csv --data-dir ./my-firm --payer p1 --file ./vendors.csv
sef preflight --data-dir ./my-firm --channel all
sef export-iris --data-dir ./my-firm --out ./iris-2026.xml --type O --test T --tcc A1B2C --phone 3375550100
sef export-efw2 --data-dir ./my-firm --payer p1 --out ./w2-2026.efw2
sef rollover --data-dir ./my-firm --from-year 2025 --to-year 2026 --client client-a
sef export-client-archive --data-dir ./my-firm --client client-a --out ./client-a-binder
sef verify-client-archive --file ./client-a-binder/client-archive.json
sef check-update
sef check-update --json
sef whats-new
sef license status --data-dir ./my-firm
sef license activate SOV1.example.signature --data-dir ./my-firm
```

## Honest Limits & Scope

- Generates deterministic IRS IRIS A2A XML and SSA EFW2 files offline (zero network calls); actual transmission still requires your own free IRS IRIS TCC or SSA BSO login.
- Local IRIS validation checks Pub 5718 structure, namespaces, TCC/UTID format, TIN digits, IRS decimal amounts, record-count tie-outs, and Original/Correction/Replacement reference IDs. It is **not** live IRS XSD validation or ATS certification. Official IRIS XSD packages are distributed only through IRS e-Services SOR and are not bundled here (**CPA REVIEW ITEM**).
- Spec C S5-21 (`xmllint --schema` against the official IRS XSD package) remains deferred until the SOR package is available to this repository. Tests do run `xmllint` against a local structural XSD that encodes the published envelope and form-detail element names. Linux CI installs `libxml2-utils` so `xmllint` is present.
- TY2026 IRIS schema fixes `VoidInd` to `0`; voids are filed as zero-amount corrections (**CPA REVIEW ITEM**).
- Recipient `entityType` and 1099-NEC `paymentCategory` are persisted by `upsertRecipient` / `recordForm` and drive C/S-corp reportability on stored data.
- IRIS XML export skips non-reportable 1099-NEC/MISC forms by default (`includeNonReportable: true` force-includes them) and reports the skipped count.
- IRS SMF027: TestCd `T` requires a `000`-prefixed issuer TIN; use TestCd `P` for production.
- Does not perform live IRS TIN Matching API calls (offline format + W-9 governance only).
- Does not transmit state-only direct-upload formats outside CF/SF and EFW2 `RS` records.
- Does not emit TY2026 OBBBA cash-tip / TTOC / overtime boxes (1099-NEC 1b-1d, 1099-MISC 13a-14).

## License

**Source-Available (Infinite Systems Commercial License)** — public and auditable for inspection and math verification; production/commercial use requires a Sovereign Suite license from https://infinitesystems.org.

Copyright (c) 2026 Infinite Systems, LLC. See [LICENSE](LICENSE).