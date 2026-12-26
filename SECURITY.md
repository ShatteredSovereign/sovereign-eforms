# Security Policy

## Reporting a Vulnerability

Please report security vulnerabilities privately via GitHub Security Advisories:
https://github.com/ShatteredSovereign/sovereign-eforms/security/advisories/new

Do not open public issues for undisclosed security vulnerabilities. We acknowledge private reports within 48 hours.

## Security Design

- **Zero runtime dependencies** and **zero telemetry** (no outbound network calls except explicit user-invoked `sef check-update`).
- **TIN Governance & Masking**: SSN/ITIN/EIN values are masked (`***-**-1234` / `**-***8133`) in logs, audit trails, UI views, and CLI stdout unless explicitly generating an IRS/SSA filing artifact or unmasked Copy B.
- **Fail-Closed Pre-Filing Gate**: Blocks IRS IRIS XML and SSA EFW2 export if any required TIN, payer EIN, TCC, or legal name is missing or malformed.
- **Loopback-Only Web UI**: Strictly bound to `127.0.0.1` with `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, and `Cache-Control: no-store`.
- **Filesystem Hardening**: `realpath` containment, cross-platform symlink rejection (`lstat` + `O_NOFOLLOW` + `fstat`), atomic temp-file + `fsync` + rename persistence, and prototype-pollution blocking on JSON parse.
- **Injection Prevention**: Bidi/control character stripping, XML escaping, and RFC-4180 CSV formula-injection neutralization.
