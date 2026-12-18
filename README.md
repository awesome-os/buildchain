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

## License

Copyright 2027 AwesomeOs contributors — Licensed under the **Apache License 2.0** (`LICENSE`).
