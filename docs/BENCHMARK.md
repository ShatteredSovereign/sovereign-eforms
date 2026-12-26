# Benchmarks

Reproducible benchmark command:

```bash
npm run build && npm run benchmark
```

## Measured Results (Node.js 24, Linux x86_64)

| Workload | Records | Artifact | Measured Time | Throughput |
| --- | ---: | --- | ---: | ---: |
| IRS IRIS XML export (with CF/SF + SHA-256 manifest) | 1,000 1099-NEC | Deterministic XML | ~24.8 ms | ~40,300 forms/sec |
| SSA EFW2 512-byte fixed-width export (RA/RE/RW/RS/RT/RF) | 500 W-2 (1,004 lines) | 512-byte CRLF flat file | ~14.8 ms | ~33,700 W-2s/sec |
| End-to-end store setup + audit chain + both exports | 1,500 forms | XML + EFW2 + SHA-256 | ~107.1 ms | ~14,000 forms/sec |
