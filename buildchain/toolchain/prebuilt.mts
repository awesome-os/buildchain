/**
 * @file buildchain/toolchain/prebuilt.mts
 * @description Syncs `package.json`, `manifest.json`, and data-only
 * `prebuilt/manifest` using SemVer-Triplet versioning, and optionally packs
 * OCI Image Manifest v1 + SHA256SUMS into `dist/`.
 */
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { computeSemverTriplet, type SemverTriplet } from './triplet.mts';

export interface PackPrebuiltOptions {
  rootDir: string;
  repoSlug: string;
  abiFiles: string[];
  implFiles: string[];
  extraNativeArtifacts?: Array<{ key: string; file: string }>;
  pack?: boolean;
}

export interface PackPrebuiltResult {
  triplet: SemverTriplet;
  sha256: string;
  commit: string;
  packed: boolean;
}

export function syncAndPackPrebuilt(opts: PackPrebuiltOptions): PackPrebuiltResult {
  const pkgPath = join(opts.rootDir, 'package.json');
  const capPath = join(opts.rootDir, 'manifest.json');
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as Record<string, unknown>;
  const cap = JSON.parse(readFileSync(capPath, 'utf8')) as Record<string, unknown>;

  const triplet = computeSemverTriplet({
    rootDir: opts.rootDir,
    abiFiles: opts.abiFiles,
    signaturePayload: {
      id: cap.id,
      kinds: cap.kinds,
      isolation: cap.isolation,
      osCaps: cap.osCaps,
      provides: cap.provides,
      requires: cap.requires,
    },
    implFiles: opts.implFiles,
  });

  pkg.version = triplet.version;
  cap.version = triplet.version;
  cap.triplet = { abi: triplet.abi, signature: triplet.signature, impl: triplet.impl };
  writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
  writeFileSync(capPath, JSON.stringify(cap, null, 2) + '\n', 'utf8');

  const bundleFiles = ['LICENSE', 'manifest.json', ...opts.abiFiles, ...opts.implFiles];
  const filesMap: Record<string, string> = {};
  for (const rel of bundleFiles) {
    const full = join(opts.rootDir, rel);
    if (existsSync(full)) filesMap[rel] = readFileSync(full, 'utf8');
  }

  const ociLayerBytes = Buffer.from(
    JSON.stringify(
      {
        schemaVersion: 2,
        mediaType: 'application/vnd.awesome-os.capability.layer.v1+json',
        id: cap.id,
        version: triplet.version,
        triplet: { abi: triplet.abiFull, signature: triplet.signatureFull, impl: triplet.implFull },
        files: filesMap,
      },
      null,
      2,
    ) + '\n',
    'utf8',
  );
  const sha256 = createHash('sha256').update(ociLayerBytes).digest('hex');

  let commit = '0000000000000000000000000000000000000000';
  try {
    commit = execSync('git rev-parse HEAD', { cwd: opts.rootDir, encoding: 'utf8' }).trim();
  } catch {}

  const manifestPath = join(opts.rootDir, 'prebuilt', 'manifest');
  const prevNativeDigests = new Map<string, string>();
  if (existsSync(manifestPath)) {
    for (const rawLine of readFileSync(manifestPath, 'utf8').split(/\r?\n/)) {
      const m = rawLine.trim().match(/^([a-z0-9_]+)=([a-f0-9]{64})$/i);
      if (m && /^(elf|pe|macho|efi)_/i.test(m[1]!)) {
        prevNativeDigests.set(m[1]!, m[2]!.toLowerCase());
      }
    }
  }

  const nativeEntries: Array<{ key: string; file: string; sha256: string; preserved?: boolean }> = [];
  const handledKeys = new Set<string>();
  for (const nt of opts.extraNativeArtifacts ?? []) {
    const p = join(opts.rootDir, 'dist', nt.file);
    if (existsSync(p)) {
      nativeEntries.push({
        key: nt.key,
        file: nt.file,
        sha256: createHash('sha256').update(readFileSync(p)).digest('hex'),
      });
      handledKeys.add(nt.key);
    } else if (prevNativeDigests.has(nt.key)) {
      // Preserve previously pinned native artifact digest when binary is not built in this run (e.g. bot sync).
      nativeEntries.push({
        key: nt.key,
        file: nt.file,
        sha256: prevNativeDigests.get(nt.key)!,
        preserved: true,
      });
      handledKeys.add(nt.key);
    }
  }
  for (const [key, digest] of prevNativeDigests.entries()) {
    if (!handledKeys.has(key)) {
      nativeEntries.push({ key, file: '', sha256: digest, preserved: true });
    }
  }

  const targets = ['win32_x86_64', 'linux_x86_64', 'linux_aarch64', 'darwin_arm64'] as const;
  const release = `https://github.com/${opts.repoSlug}/releases/download/${triplet.tag}`;

  const lines = [
    `# Release OCI layers for ${opts.repoSlug} (data-only, SHA-256 pinned)`,
    `# Auto-maintained via SemVer-Triplet Algebra: ${triplet.version}`,
    `abi=${triplet.abi}`,
    `signature=${triplet.signature}`,
    `impl=${triplet.impl}`,
    `version=${triplet.version}`,
    `release=${release}`,
    `source_commit=${commit}`,
    ...nativeEntries.map((e) => `${e.key}=${e.sha256}`),
    ...targets.map((t) => `${t}=${sha256}`),
  ];

  mkdirSync(join(opts.rootDir, 'prebuilt'), { recursive: true });
  writeFileSync(join(opts.rootDir, 'prebuilt', 'manifest'), lines.join('\n') + '\n', 'utf8');

  if (opts.pack) {
    const distDir = join(opts.rootDir, 'dist');
    mkdirSync(distDir, { recursive: true });
    const sums: string[] = [];
    for (const t of targets) {
      const fn = `${t}-${triplet.abi}.oci.json`;
      writeFileSync(join(distDir, fn), ociLayerBytes);
      sums.push(`${sha256}  ${fn}`);
    }
    for (const e of nativeEntries) {
      if (!e.preserved && e.file) sums.push(`${e.sha256}  ${e.file}`);
    }
    writeFileSync(join(distDir, 'SHA256SUMS.txt'), sums.join('\n') + '\n', 'utf8');
    writeFileSync(
      join(distDir, 'oci-image-manifest.json'),
      JSON.stringify(
        {
          schemaVersion: 2,
          mediaType: 'application/vnd.oci.image.manifest.v1+json',
          annotations: {
            'org.opencontainers.image.title': cap.name,
            'org.opencontainers.image.version': triplet.version,
            'org.opencontainers.image.licenses': 'Apache-2.0',
            'org.opencontainers.image.revision': commit,
            'io.awesome-os.capability.id': cap.id,
            'io.awesome-os.capability.abi': triplet.abi,
            'io.awesome-os.capability.signature': triplet.signature,
            'io.awesome-os.capability.impl': triplet.impl,
          },
          layers: targets.map((t) => ({
            mediaType: 'application/vnd.awesome-os.capability.layer.v1+json',
            digest: `sha256:${sha256}`,
            size: ociLayerBytes.byteLength,
            annotations: { 'io.awesome-os.target': t },
          })),
        },
        null,
        2,
      ) + '\n',
      'utf8',
    );
  }

  return { triplet, sha256, commit, packed: Boolean(opts.pack) };
}
