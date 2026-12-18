/**
 * @file buildchain/toolchain/triplet.mts
 * @description **SemVer-Triplet Algebra** self-bumping content-hash versioning:
 * `0.0.0-t<abi8>.<sig8>.<impl8>.0`
 *
 * Computes deterministic `(abi, signature, impl)` hashes on ingestion so
 * version bumps happen automatically with zero manual version management.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface SemverTriplet {
  abi: string;
  signature: string;
  impl: string;
  abiFull: string;
  signatureFull: string;
  implFull: string;
  version: string;
  tag: string;
}

export function sha256Files(rootDir: string, relPaths: string[]): string {
  const h = createHash('sha256');
  const sorted = [...relPaths].sort();
  for (const rel of sorted) {
    const full = join(rootDir, rel);
    if (!existsSync(full)) continue;
    h.update(rel.replace(/\\/g, '/') + '\n');
    h.update(readFileSync(full));
  }
  return h.digest('hex');
}

export function computeSemverTriplet(opts: {
  rootDir: string;
  abiFiles: string[];
  signaturePayload: unknown;
  implFiles: string[];
}): SemverTriplet {
  const abiFull = sha256Files(opts.rootDir, opts.abiFiles);
  const signatureFull = createHash('sha256')
    .update(JSON.stringify(opts.signaturePayload))
    .digest('hex');
  const implFull = sha256Files(opts.rootDir, opts.implFiles);

  const abi = abiFull.slice(0, 8);
  const signature = signatureFull.slice(0, 8);
  const impl = implFull.slice(0, 8);
  const version = `0.0.0-t${abi}.${signature}.${impl}.0`;

  return {
    abi,
    signature,
    impl,
    abiFull,
    signatureFull,
    implFull,
    version,
    tag: `v${version}`,
  };
}
