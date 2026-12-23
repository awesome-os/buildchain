# Awesome-OS Four Outer Zones Architecture

> **Source of truth note:** AI agents read `abi/` and auto-generated build-graph manifests — never prose in `docs/` that can drift out of date.

## Outer Zone Layout

| Zone | Directory | Responsibility | Hard Boundary Rule |
| :--- | :--- | :--- | :--- |
| **Zone 1: Entry** | `boot/` (`bios-mbr`, `uefi-gop`, `netboot`, `wasi-wasm`) | Load kernel + initial CAS payload, fill out `abi/boot.abi` (128 bytes), and jump. | `core/` and `drivers/` never know or care which boot variant launched them. |
| **Zone 2: Runtime OS** | `arch/`, `platform/`, `bus/`, `drivers/`, `core/`, `policy/` | Target-side 4-plane operating system. | Never imports host compilers, packagers, or installers. |
| **Zone 3: Host Toolchain** | `toolchain/` (`compiler/`, `packager/`, `sdk/`, `profiles/`) | Runs on dev/CI host to compile, resolve CAS target keys, and assemble images. | Never imported by `core/` or `drivers/`. |
| **Zone 4: Compositions & Docs** | `products/` (`installer/`, `desktop/`, `headless-node/`) + `docs/` | Thin deployable assemblies and human-readable architecture docs. | `installer/` is a thin product composition, not a core subsystem. |

## `wasi-wasm` as a Zone 1 Boot Target

`boot/wasi-wasm/` is a host/boot environment providing virtual memory, clocks, and I/O shims that hands off `abi/boot.abi` just like BIOS, UEFI GOP, or PXE. This lets `core/` and `policy/` boot and run tests inside a Wasm runner on a dev machine with zero special-casing inside the OS.
