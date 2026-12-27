# Architecture

`sovereign-eforms` is structured into seven clean layers with zero circular imports and zero runtime dependencies:

- `src/core/`: Exact integer-cent money arithmetic, strict validators, bidi/control sanitization, formula-safe CSV parser/encoder, and hardened atomic filesystem I/O.
- `src/module-contract/`: `sovereign.module.v1` manifest (`sovereign.eforms.v1`), non-destructive `eforms/` directory resolver, and RBAC rules.
- `src/domain/`: Payer/recipient store, EIN/SSN/ITIN validation & masking, W-9 & IRC §3406 backup withholding flags, Tax Year 2025/2026 rules, 1099-NEC/MISC reportability (including C/S-corp exceptions), 1099/1098/W-2/W-3 form lifecycle (original/corrected/void), exact client-file isolation, year-over-year rollover, additive schema migration, recursively masked client binder export with fail-closed verification, fail-closed pre-filing gate, and hash-chained audit log.
- `src/transmitters/`: Deterministic IRS IRIS A2A XML exporter aligned to Pub 5718 (year-pinned schema packages, CF/SF indicators, Form 1096 control sheet, SHA-256 manifest, structural validator) and exact 512-byte fixed-width SSA EFW2 exporter (`RA`, `RE`, `RW`, `RS`, `RT`, `RF`). Live IRS SOR XSD/ATS certification remains a **CPA REVIEW ITEM**.
- `src/import/`: Formula-injection-safe CSV importer for QuickBooks/Sage exports, JSON bridge adapters for `sovereign-accounting` AP vendors and `sovereign-payroll` W-2 summaries, and a fail-closed `sovereign.entity-profile.v1` reader that auto-fills payer/employer metadata with masked EIN summaries.
- `src/ui/`: Sovereign dark-obsidian Web UI with 4-pointed Crown SVG emblem, calibrated Copy B/Copy 2 printable HTML renderer (X/Y mm offsets), entity-profile import panel, and loopback-only HTTP server (`127.0.0.1` / `localhost`, non-loopback binds rejected).
- `src/cli/`: Standalone `sef` CLI (`profile import`, `--entity-profile`, `ui --host/--port/--open/--no-open`), offline >90-day build-age hint, manual zero-telemetry `check-update` (human-readable by default, JSON with `--json`) with a local multi-version changelog delta, and dismissible first-launch `whats-new` state that refuses vault paths.
