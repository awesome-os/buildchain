import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  buildClangCrossPlan,
  DEFAULT_SYSROOT_INCLUDE,
  generateSigningKeyPair,
  isValidPe32PlusImage,
  signPrebuiltManifest,
  verifyPrebuiltManifestSignature,
} from '../buildchain/toolchain/index.mts';
import {
  capabilityManifest,
  createBuildchainCapability,
} from '../buildchain/nativ/index.mts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

test('buildchain/toolchain exposes freestanding UEFI sysroot and pure Clang+LLD cross-build plans', () => {
  assert.ok(existsSync(join(DEFAULT_SYSROOT_INCLUDE, 'stdint.h')));
  assert.ok(existsSync(join(DEFAULT_SYSROOT_INCLUDE, 'stddef.h')));
  assert.ok(existsSync(join(DEFAULT_SYSROOT_INCLUDE, 'uefi.h')));

  const plan = buildClangCrossPlan({
    target: 'uefi-x86_64',
    sources: ['native/efi_boot_main.c'],
    outputPath: 'dist/BOOTX64.EFI',
  });
  assert.ok(plan.args.includes('--target=x86_64-unknown-windows'));
  assert.ok(plan.args.includes('-fuse-ld=lld-link'));
  assert.ok(plan.args.includes('-Wl,-subsystem:efi_application'));

  const mz = new Uint8Array(64);
  mz[0] = 0x4d;
  mz[1] = 0x5a;
  assert.equal(isValidPe32PlusImage(mz), true);
});

test('buildchain/nativ enforces sandboxed roots and conforms to SemVer-Triplet manifest', () => {
  assert.equal(capabilityManifest.id, 'io.github.awesome-os.buildchain');
  assert.equal(capabilityManifest.license, 'Apache-2.0');
  assert.match(String(capabilityManifest.version), /^0\.0\.0-t[a-f0-9]{8}\.[a-f0-9]{8}\.[a-f0-9]{8}\.0$/);

  const cap = createBuildchainCapability({ allowedRoots: [root] });
  const plan = cap['buildchain.plan']({
    target: 'uefi-aarch64',
    sources: ['efi.c'],
    outputPath: join(root, 'dist', 'BOOTAA64.EFI'),
  });
  assert.ok(plan.args.includes('--target=aarch64-unknown-windows'));

  assert.throws(
    () =>
      cap['buildchain.plan']({
        target: 'uefi-x86_64',
        sources: ['efi.c'],
        outputPath: 'C:\\Windows\\System32\\forbidden.efi',
      }),
    /Capability sandbox denied/,
  );

  const prebuiltText = readFileSync(join(root, 'prebuilt', 'manifest'), 'utf8');
  assert.match(prebuiltText, /^abi=[a-f0-9]{8}$/m);
  assert.match(prebuiltText, /^signature=[a-f0-9]{8}$/m);
  assert.match(prebuiltText, /^impl=[a-f0-9]{8}$/m);
});

test('buildchain/toolchain signs and verifies prebuilt/manifest with Ed25519', () => {
  const manifestText = readFileSync(join(root, 'prebuilt', 'manifest'), 'utf8');
  const keyPair = generateSigningKeyPair();
  const wrongKeyPair = generateSigningKeyPair();

  assert.match(keyPair.publicKeyPem, /^-----BEGIN PUBLIC KEY-----/);
  assert.match(keyPair.privateKeyPem, /^-----BEGIN PRIVATE KEY-----/);
  assert.match(keyPair.keyId, /^[a-f0-9]{16}$/);
  assert.notEqual(keyPair.keyId, wrongKeyPair.keyId);

  const signed = signPrebuiltManifest(manifestText, keyPair.privateKeyPem);
  assert.match(signed.signatureHex, /^[a-f0-9]{128}$/);
  assert.equal(signed.keyId, keyPair.keyId);
  assert.match(signed.payloadSha256, /^[a-f0-9]{64}$/);
  assert.ok(!Number.isNaN(Date.parse(signed.signedAt)), 'signedAt must be a valid ISO timestamp');

  assert.equal(
    verifyPrebuiltManifestSignature(manifestText, signed.signatureHex, keyPair.publicKeyPem),
    true,
    'valid Ed25519 signature must pass verification',
  );

  const tamperedManifest = manifestText + '# tampered\n';
  assert.equal(
    verifyPrebuiltManifestSignature(tamperedManifest, signed.signatureHex, keyPair.publicKeyPem),
    false,
    'tampered manifest must fail verification',
  );

  assert.equal(
    verifyPrebuiltManifestSignature(manifestText, signed.signatureHex, wrongKeyPair.publicKeyPem),
    false,
    'wrong public key must fail verification',
  );

  assert.equal(
    verifyPrebuiltManifestSignature(manifestText, 'deadbeef', keyPair.publicKeyPem),
    false,
    'malformed signature hex must fail verification',
  );
});
