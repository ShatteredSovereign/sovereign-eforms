# Changelog

## 0.1.0 - 2026-12-26

- Initial release of `sovereign-eforms` (`sef` CLI + `sovereign.module.v1` bolt-in).
- Payer, recipient, and W-9 / TIN governance with EIN/SSN/ITIN validation, masking, and 24% IRC §3406 backup withholding flags.
- Tax Year 2025 & 2026 forms engine: 1099-NEC, 1099-MISC, 1099-INT, 1099-DIV, 1099-R, 1099-K, 1098, and W-2/W-3 with original/corrected/void lifecycle and hash-chained audit log.
- Fail-closed pre-filing gate, deterministic IRS IRIS XML exporter (with CF/SF indicators & SHA-256 manifest), and exact 512-byte SSA EFW2 exporter (`RA`, `RE`, `RW`, `RS`, `RT`, `RF`).
- Formula-injection-safe CSV importer and JSON bridge adapters for `sovereign-accounting` and `sovereign-payroll`.
- Loopback-only dark-obsidian Web UI with 4-pointed Sovereign Crown SVG emblem and X/Y mm calibrated Copy B / Copy 2 HTML print renderer.
