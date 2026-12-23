import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import {
  BOOT_ABI_VERSION,
  BOOT_HANDOFF_SIZE,
  decodeBootHandoff,
  encodeBootHandoff,
} from '../buildchain/toolchain/boot-handoff.mts';
import {
  createWasiWasmBootHandoff,
  emitWasiWasmBootHandoff,
  validateWasiWasmBootHandoff,
} from '../boot/wasi-wasm/index.mts';

test('wasi-wasm boot shim round-trips canonical 128-byte BootHandoff with headless default', () => {
  const encoded = emitWasiWasmBootHandoff({
    flags: 0x05n,
    memMapPtr: 0x10000n,
    memMapCount: 4,
    memMapEntrySize: 24,
    casRootPtr: 0x20000n,
  });

  assert.equal(encoded.byteLength, BOOT_HANDOFF_SIZE);

  const decoded = validateWasiWasmBootHandoff(encoded);
  assert.equal(decoded.version, BOOT_ABI_VERSION);
  assert.equal(decoded.source, 'wasi-wasm');
  assert.equal(decoded.flags, 0x05n);
  assert.equal(decoded.memMapPtr, 0x10000n);
  assert.equal(decoded.memMapCount, 4);
  assert.equal(decoded.memMapEntrySize, 24);
  assert.equal(decoded.fbBase, 0n);
  assert.equal(decoded.fbWidth, 0);
  assert.equal(decoded.fbHeight, 0);
  assert.equal(decoded.fbStrideBytes, 0);
  assert.equal(decoded.fbPixelFormat, 0);
  assert.equal(decoded.casRootPtr, 0x20000n);
  assert.equal(decoded.casRootLen, 0n);
  assert.deepEqual(decoded.casRootSha256, new Uint8Array(32));
  assert.deepEqual(decodeBootHandoff(encoded), decoded);
});

test('wasi-wasm boot shim computes SHA-256 CAS root digest and defaults casRootLen', () => {
  const casPayload = new TextEncoder().encode('awesome-os-wasi-cas-root');
  const expectedDigest = new Uint8Array(createHash('sha256').update(casPayload).digest());

  const encoded = emitWasiWasmBootHandoff({
    memMapPtr: 0x4000n,
    casRootPtr: 0x8000n,
    casPayload,
  });

  const decoded = validateWasiWasmBootHandoff(encoded);
  assert.equal(decoded.casRootLen, BigInt(casPayload.byteLength));
  assert.deepEqual(decoded.casRootSha256, expectedDigest);
});

test('wasi-wasm boot shim rejects invalid payloads and non-wasi-wasm sources', () => {
  // Wrong buffer length
  assert.throws(() => validateWasiWasmBootHandoff(new Uint8Array(64)), /128-byte/);

  // Corrupted magic bytes
  const badMagic = emitWasiWasmBootHandoff();
  badMagic[0] ^= 0xff;
  assert.throws(() => validateWasiWasmBootHandoff(badMagic), /magic/i);

  // Unsupported ABI version
  const badVersion = emitWasiWasmBootHandoff();
  new DataView(badVersion.buffer).setUint32(8, 99, true);
  assert.throws(() => validateWasiWasmBootHandoff(badVersion), /version/i);

  // Non-wasi-wasm boot source
  const uefiHandoff = encodeBootHandoff({
    ...createWasiWasmBootHandoff(),
    source: 'uefi-gop',
  });
  assert.throws(() => validateWasiWasmBootHandoff(uefiHandoff), /wasi-wasm/);

  // Invalid SHA-256 digest length
  assert.throws(
    () => emitWasiWasmBootHandoff({ casRootSha256: new Uint8Array(16) }),
    /32-byte/,
  );

  // Non-Uint8Array CAS payload
  assert.throws(
    () => emitWasiWasmBootHandoff({ casPayload: 'invalid' as unknown as Uint8Array }),
    TypeError,
  );
});
