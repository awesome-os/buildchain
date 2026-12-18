/**
 * @file buildchain/nativ/capability.mts
 * @description Awesome-OS **Native Capability** implementation of the Buildchain
 * (`io.github.awesome-os.buildchain`).
 *
 * Designed for zero-ambient-authority consumption inside Compositor Osmium and
 * Antigravity Project actors via revocable `CapabilityLease` proxies.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildClangCrossPlan,
  isValidPe32PlusImage,
  runClangCrossBuild,
  type CrossTarget,
} from '../toolchain/clang-cross.mts';
import { computeSemverTriplet } from '../toolchain/triplet.mts';
import { syncAndPackPrebuilt, type PackPrebuiltOptions } from '../toolchain/prebuilt.mts';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

export const capabilityManifest = JSON.parse(
  readFileSync(join(repoRoot, 'manifest.json'), 'utf8'),
) as Record<string, unknown>;

export interface BuildchainNativeCapability {
  'buildchain.plan': (opts: {
    target: CrossTarget;
    sources: string[];
    outputPath: string;
    includeDirs?: string[];
    entry?: string;
  }) => ReturnType<typeof buildClangCrossPlan>;
  'buildchain.compile': (opts: {
    target: CrossTarget;
    sources: string[];
    outputPath: string;
    includeDirs?: string[];
    entry?: string;
  }) => { outputPath: string; byteLength: number; isPe32Plus: boolean };
  'buildchain.triplet': (opts: {
    rootDir: string;
    abiFiles: string[];
    signaturePayload: unknown;
    implFiles: string[];
  }) => ReturnType<typeof computeSemverTriplet>;
  'buildchain.packOci': (opts: PackPrebuiltOptions) => ReturnType<typeof syncAndPackPrebuilt>;
}

export function createBuildchainCapability(options?: {
  allowedRoots?: string[];
}): BuildchainNativeCapability {
  const allowedRoots = options?.allowedRoots?.map((r) => r.toLowerCase());

  const assertPathAllowed = (targetPath: string) => {
    if (!allowedRoots || allowedRoots.length === 0) return;
    const norm = targetPath.toLowerCase();
    if (!allowedRoots.some((r) => norm.startsWith(r))) {
      throw new Error(`Capability sandbox denied path outside allowedRoots: ${targetPath}`);
    }
  };

  return {
    'buildchain.plan': (opts) => {
      assertPathAllowed(opts.outputPath);
      return buildClangCrossPlan(opts);
    },
    'buildchain.compile': (opts) => {
      assertPathAllowed(opts.outputPath);
      const plan = buildClangCrossPlan(opts);
      const res = runClangCrossBuild(plan);
      return {
        outputPath: res.outputPath,
        byteLength: res.bytes.byteLength,
        isPe32Plus: isValidPe32PlusImage(res.bytes),
      };
    },
    'buildchain.triplet': (opts) => {
      assertPathAllowed(opts.rootDir);
      return computeSemverTriplet(opts);
    },
    'buildchain.packOci': (opts) => {
      assertPathAllowed(opts.rootDir);
      return syncAndPackPrebuilt(opts);
    },
  };
}
