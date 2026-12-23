/**
 * @file boot/wasi-wasm/index.mts
 * @description Zone 1 `wasi-wasm` boot shim emitting a canonical 128-byte
 * `abi/boot.abi` `BootHandoff` struct for headless or framebuffer-backed
 * WASI/Wasm guests. Zero external dependencies; `erasableSyntaxOnly` compliant.
 */

import { createHash } from 'node:crypto';
import {
  BOOT_ABI_VERSION,
  BOOT_HANDOFF_SIZE,
  decodeBootHandoff,
  encodeBootHandoff,
  type BootHandoff,
} from '../../buildchain/toolchain/boot-handoff.mts';

export { BOOT_ABI_VERSION, BOOT_HANDOFF_SIZE };

export interface WasiWasmBootOptions {
  /** Optional boot flags bitmask (default: 0n). */
  flags?: bigint;
  /** Virtual memory map pointer inside Wasm linear memory (default: 0n). */
  memMapPtr?: bigint;
  /** Number of entries in the virtual memory map (default: 0). */
  memMapCount?: number;
  /** Size in bytes of each memory map entry (default: 0). */
  memMapEntrySize?: number;
  /** Linear framebuffer base address (default: 0n for headless WASI/Wasm). */
  fbBase?: bigint;
  fbWidth?: number;
  fbHeight?: number;
  fbStrideBytes?: number;
  fbPixelFormat?: number;
  /** Pointer to the initial CAS root payload in linear memory (default: 0n). */
  casRootPtr?: bigint;
  /** Length of the CAS root payload; defaults to casPayload.byteLength or 0n. */
  casRootLen?: bigint;
  /** Optional raw CAS payload whose SHA-256 digest populates casRootSha256. */
  casPayload?: Uint8Array;
  /** Optional precomputed 32-byte SHA-256 digest (used when casPayload is omitted). */
  casRootSha256?: Uint8Array;
  /** Optional ACPI RSDP pointer (default: 0n). */
  acpiRsdpPtr?: bigint;
  /** Optional Device Tree Blob pointer (default: 0n). */
  dtbPtr?: bigint;
}

const ZERO_SHA256 = new Uint8Array(32);

function resolveCasDigest(options: WasiWasmBootOptions): Uint8Array {
  if (options.casPayload !== undefined) {
    if (!(options.casPayload instanceof Uint8Array)) {
      throw new TypeError('casPayload must be a Uint8Array');
    }
    const digest = createHash('sha256').update(options.casPayload).digest();
    return new Uint8Array(digest.buffer, digest.byteOffset, digest.byteLength);
  }
  if (options.casRootSha256 !== undefined) {
    if (!(options.casRootSha256 instanceof Uint8Array) || options.casRootSha256.byteLength !== 32) {
      throw new Error(
        `casRootSha256 must be a 32-byte Uint8Array, got ${
          options.casRootSha256 instanceof Uint8Array ? options.casRootSha256.byteLength : typeof options.casRootSha256
        }`,
      );
    }
    return options.casRootSha256.slice();
  }
  return ZERO_SHA256.slice();
}

/**
 * Constructs a validated `BootHandoff` record for the `wasi-wasm` Zone 1 target.
 */
export function createWasiWasmBootHandoff(options: WasiWasmBootOptions = {}): BootHandoff {
  const casRootSha256 = resolveCasDigest(options);
  const casRootLen =
    options.casRootLen ?? (options.casPayload !== undefined ? BigInt(options.casPayload.byteLength) : 0n);

  return {
    version: BOOT_ABI_VERSION,
    source: 'wasi-wasm',
    flags: options.flags ?? 0n,
    memMapPtr: options.memMapPtr ?? 0n,
    memMapCount: options.memMapCount ?? 0,
    memMapEntrySize: options.memMapEntrySize ?? 0,
    fbBase: options.fbBase ?? 0n,
    fbWidth: options.fbWidth ?? 0,
    fbHeight: options.fbHeight ?? 0,
    fbStrideBytes: options.fbStrideBytes ?? 0,
    fbPixelFormat: options.fbPixelFormat ?? 0,
    casRootPtr: options.casRootPtr ?? 0n,
    casRootLen,
    casRootSha256,
    acpiRsdpPtr: options.acpiRsdpPtr ?? 0n,
    dtbPtr: options.dtbPtr ?? 0n,
  };
}

/**
 * Encodes a `wasi-wasm` `BootHandoff` into its canonical 128-byte `abi/boot.abi`
 * representation and validates it via round-trip decode.
 */
export function emitWasiWasmBootHandoff(options: WasiWasmBootOptions = {}): Uint8Array {
  const handoff = createWasiWasmBootHandoff(options);
  const encoded = encodeBootHandoff(handoff);
  validateWasiWasmBootHandoff(encoded);
  return encoded;
}

/**
 * Decodes and validates a canonical 128-byte `abi/boot.abi` buffer, ensuring
 * the boot source is `wasi-wasm`.
 */
export function validateWasiWasmBootHandoff(bytes: Uint8Array): BootHandoff {
  const decoded = decodeBootHandoff(bytes);
  if (decoded.source !== 'wasi-wasm') {
    throw new Error(`Expected BootHandoff source "wasi-wasm", got "${decoded.source}"`);
  }
  return decoded;
}
