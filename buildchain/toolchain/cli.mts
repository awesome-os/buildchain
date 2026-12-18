#!/usr/bin/env node
/**
 * @file buildchain/toolchain/cli.mts
 * @description Legacy OS Host Bootstrap CLI for Awesome-OS Buildchain.
 * Runs on normal Windows / Linux / macOS Node.js 22+ with zero dependencies.
 */
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildClangCrossPlan, runClangCrossBuild, type CrossTarget } from './clang-cross.mts';
import { syncAndPackPrebuilt } from './prebuilt.mts';

const [cmd, ...rest] = process.argv.slice(2);
const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

if (!cmd || cmd === 'help' || cmd === '--help') {
  console.log([
    'Awesome-OS Buildchain (Legacy Host Toolchain CLI)',
    '  prebuilt [--pack]                           Sync SemVer-Triplet manifests & optional OCI dist/',
    '  compile <target> <src.c> <out> [--dry-run]  Cross-compile via pure Clang + LLD + freestanding sysroot',
  ].join('\n'));
  process.exit(0);
}

if (cmd === 'prebuilt') {
  const res = syncAndPackPrebuilt({
    rootDir: repoRoot,
    repoSlug: 'awesome-os/buildchain',
    abiFiles: [
      'buildchain/toolchain/sysroot/include/stdint.h',
      'buildchain/toolchain/sysroot/include/stddef.h',
      'buildchain/toolchain/sysroot/include/uefi.h',
    ],
    implFiles: [
      'buildchain/toolchain/clang-cross.mts',
      'buildchain/toolchain/triplet.mts',
      'buildchain/toolchain/prebuilt.mts',
      'buildchain/toolchain/signing.mts',
      'buildchain/toolchain/cli.mts',
      'buildchain/toolchain/index.mts',
      'buildchain/nativ/capability.mts',
      'buildchain/nativ/index.mts',
    ],
    pack: rest.includes('--pack'),
  });
  console.log(JSON.stringify({ ok: true, version: res.triplet.version, tag: res.triplet.tag, triplet: { abi: res.triplet.abi, signature: res.triplet.signature, impl: res.triplet.impl }, sha256: res.sha256, packed: res.packed }));
} else if (cmd === 'compile') {
  const [target, src, out] = rest;
  if (!target || !src || !out) {
    console.error('Usage: compile <target> <src.c> <out> [--dry-run]');
    process.exit(1);
  }
  const plan = buildClangCrossPlan({
    target: target as CrossTarget,
    sources: [src],
    outputPath: out,
  });
  if (rest.includes('--dry-run')) {
    console.log(JSON.stringify(plan, null, 2));
  } else {
    const built = runClangCrossBuild(plan);
    console.log(JSON.stringify({ ok: true, outputPath: built.outputPath, bytes: built.bytes.byteLength }));
  }
} else {
  console.error('Unknown command:', cmd);
  process.exit(1);
}
