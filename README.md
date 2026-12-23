# Awesome-OS Buildchain (`#awesome-os/buildchain`)

Isolated cross-compilation buildchain cleanly split into two layers:

- **`buildchain/toolchain/`** — Legacy OS Host Bootstrap running on standard Windows, Linux, and macOS Node.js 22+ with pure **Clang + LLD** and our minimal freestanding UEFI/C11 sysroot (`sysroot/include/`). Includes the **SemVer-Triplet** (`0.0.0-t<abi8>.<sig8>.<impl8>.0`) self-bumping engine and OCI `prebuilt/manifest` packager.
- **`buildchain/nativ/`** — Awesome-OS **Native Capability** (`io.github.awesome-os.buildchain`) exposing sandboxed, lease-gated `buildchain.plan`, `buildchain.compile`, `buildchain.triplet`, and `buildchain.packOci` operations for Compositor Osmium and Antigravity project actors.

## Quick Start

```powershell
# Sync SemVer-Triplet manifests & pack OCI layers
npm run build:prebuilt

# Run tests
npm test

# Dry-run a UEFI x86_64 Clang+LLD cross-compile plan
node buildchain/toolchain/cli.mts compile uefi-x86_64 native/efi_boot_main.c dist/BOOTX64.EFI --dry-run
```

## Design Foundations: Minimalism (MDL) & Verifiable Swarms (SMAT)

Awesome-OS buildchain architecture is grounded in two complementary principles: **Kolmogorov / Minimum Description Length (MDL)** (Shaw et al., Google DeepMind) and **Self-Recruiting Agent Collectives** (SMAT, Microsoft Research, SMT-COMP 2026).

- **Minimal compiled description length (MDL)** — `abi/` contracts, freestanding `sysroot/include/` headers, and declarative `buildchain/toolchain/target-profile.mts` profiles strip away implicit host state and redundant glue so each artifact approaches the shortest deterministic program needed to reproduce it.
- **Hard isolation & independent verification (SMAT)** — `buildchain/toolchain/plane-guard.mts` enforces strict plane boundaries between host bootstrap and native capabilities, while the 2-tier Content-Addressable Store (CAS) keys build outputs by cryptographic digest. Any self-recruiting agent in a swarm can independently rebuild, cross-check, and reuse artifacts byte-for-byte without trusting a central coordinator.

## License

Copyright 2027 AwesomeOs contributors — Licensed under the **Apache License 2.0** (`LICENSE`).
