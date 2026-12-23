/**
 * @file infra/toolchain/target-profile.mts
 * @description Canonical 4-part Target Tuple (`<isa>-<baseline_or_uarch>-<abi>@<dispatch_mode>`),
 * sorted feature-bitmask normalizer, 2-tier CAS target key hashing, and bitwise
 * compatibility resolution lattice for Awesome-OS capabilities.
 *
 * Separates binary compatibility (ISA + required features + ABI) from microarch
 * scheduling (`uarch.tune`) and dispatch strategy (`static` vs `boot`).
 *
 * Zero external dependencies, `erasableSyntaxOnly: true`.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export type TargetIsa = 'x86_64' | 'aarch64' | 'riscv64';
export type DispatchMode = 'static' | 'boot';

export interface TargetProfile {
  $schema: 'awesome-os/profile/v1';
  id: string;
  isa: TargetIsa;
  abi: string;
  uarch: {
    arch: string;
    tune: string;
  };
  features: {
    required: string[];
    forbidden: string[];
  };
  dispatch: {
    mode: DispatchMode;
    inline_kernels?: string[];
    emit_kernels?: string[];
    strip_other_kernels: boolean;
  };
  codegen: {
    opt_level: string;
    lto: 'none' | 'thin' | 'full';
    pgo_profile: string | null;
  };
}

export interface TargetCaps {
  isa: TargetIsa;
  abi: string;
  reqFeatureMask: bigint;
  featureMask: bigint;
  uarch?: string;
  dispatchMode?: DispatchMode;
}

export interface CasArtifactCandidate {
  profileId: string;
  casKey: string;
  caps: TargetCaps;
}

const here = dirname(fileURLToPath(import.meta.url));
export const DEFAULT_PROFILES_DIR = join(here, 'profiles');

const TUPLE_RE = /^([a-z0-9_]+)-([a-z0-9_]+)-([a-z0-9_]+)@(static|dispatch)$/;

/**
 * Canonical feature alias expansion so aliases like `znver4` and its explicit
 * AVX-512 feature list produce the exact same sorted bitmask & CAS key.
 */
const FEATURE_ALIASES: Record<string, readonly string[]> = {
  'x86-64-v1': ['cmov', 'cx8', 'fpu', 'fxsr', 'mmx', 'sse', 'sse2'],
  'x86-64-v2': ['x86-64-v1', 'cx16', 'lahf_lm', 'popcnt', 'sse3', 'sse4_1', 'sse4_2', 'ssse3'],
  'x86-64-v3': ['x86-64-v2', 'avx', 'avx2', 'bmi1', 'bmi2', 'f16c', 'fma', 'lzcnt', 'movbe', 'osxsave'],
  'x86-64-v4': ['x86-64-v3', 'avx512bw', 'avx512cd', 'avx512dq', 'avx512f', 'avx512vl'],
  znver4: ['x86-64-v4', 'avx512vnni', 'avx512vbmi', 'avx512vbmi2', 'avx512bf16', 'vaes', 'vpclmulqdq'],
  znver5: ['znver4', 'avx512vp2intersect'],
  v9a: ['neon', 'sve', 'sve2'],
  rva23: ['rv64gc', 'rvv1'],
};

const ALL_LEAF_FEATURES: readonly string[] = [
  // x86_64 baseline & SIMD
  'cmov', 'cx8', 'fpu', 'fxsr', 'mmx', 'sse', 'sse2',
  'cx16', 'lahf_lm', 'popcnt', 'sse3', 'sse4_1', 'sse4_2', 'ssse3',
  'avx', 'avx2', 'bmi1', 'bmi2', 'f16c', 'fma', 'lzcnt', 'movbe', 'osxsave',
  'avx512bw', 'avx512cd', 'avx512dq', 'avx512f', 'avx512vl',
  'avx512vnni', 'avx512vbmi', 'avx512vbmi2', 'avx512bf16', 'avx512vp2intersect',
  'vaes', 'vpclmulqdq', 'amx-tile',
  // aarch64
  'neon', 'sve', 'sve2',
  // riscv64
  'rv64gc', 'rvv1',
];

const FEATURE_BIT_INDEX = new Map<string, bigint>(
  ALL_LEAF_FEATURES.map((feat, idx) => [feat, 1n << BigInt(idx)]),
);

export function parseTargetTuple(id: string): {
  isa: TargetIsa;
  baselineOrUarch: string;
  abi: string;
  dispatchMode: 'static' | 'dispatch';
} {
  const m = TUPLE_RE.exec(id.trim());
  if (!m) {
    throw new Error(`Invalid target tuple "${id}". Expected <isa>-<baseline_or_uarch>-<abi>@<dispatch_mode>`);
  }
  return {
    isa: m[1] as TargetIsa,
    baselineOrUarch: m[2]!,
    abi: m[3]!,
    dispatchMode: m[4] as 'static' | 'dispatch',
  };
}

export function expandFeatures(features: readonly string[]): string[] {
  const expanded = new Set<string>();
  const visiting = new Set<string>();

  function visit(raw: string): void {
    const f = raw.trim().toLowerCase();
    if (!f || visiting.has(f)) return;
    visiting.add(f);
    const alias = FEATURE_ALIASES[f];
    if (alias) {
      for (const next of alias) visit(next);
    } else {
      expanded.add(f);
    }
    visiting.delete(f);
  }

  for (const feat of features) visit(feat);
  return [...expanded].sort();
}

export function canonicalFeatureBitmask(features: readonly string[]): bigint {
  let mask = 0n;
  for (const feat of expandFeatures(features)) {
    const bit = FEATURE_BIT_INDEX.get(feat);
    if (bit === undefined) {
      throw new Error(`Unknown CPU feature "${feat}"`);
    }
    mask |= bit;
  }
  return mask;
}

export function formatFeatureBitmask(mask: bigint): string {
  return `0x${mask.toString(16)}`;
}

export function popcountBigInt(v: bigint): number {
  let x = v;
  let count = 0;
  while (x > 0n) {
    x &= x - 1n;
    count++;
  }
  return count;
}

export function baselineLevelForProfile(profile: TargetProfile): string {
  if (profile.isa === 'x86_64') {
    const mask = canonicalFeatureBitmask(profile.features.required);
    const v4 = canonicalFeatureBitmask(['x86-64-v4']);
    const v3 = canonicalFeatureBitmask(['x86-64-v3']);
    const v2 = canonicalFeatureBitmask(['x86-64-v2']);
    if ((mask & v4) === v4) return 'v4';
    if ((mask & v3) === v3) return 'v3';
    if ((mask & v2) === v2) return 'v2';
    return 'v1';
  }
  return parseTargetTuple(profile.id).baselineOrUarch;
}

export function profileToClangFlags(profile: TargetProfile): string[] {
  const flags: string[] = [
    `-march=${profile.uarch.arch}`,
    `-mtune=${profile.uarch.tune}`,
    `-${profile.codegen.opt_level}`,
  ];
  if (profile.codegen.lto !== 'none') {
    flags.push(`-flto=${profile.codegen.lto}`);
  }
  if (profile.codegen.pgo_profile) {
    flags.push(`-fprofile-use=${profile.codegen.pgo_profile}`);
  }
  flags.push(profile.dispatch.mode === 'static' ? '-DAWESOME_DISPATCH_STATIC=1' : '-DAWESOME_DISPATCH_BOOT=1');
  return flags;
}

/**
 * Computes the deterministic CAS target key for a capability build.
 * - ABI-invariant capabilities (`specialize: false`, 95%): hash only `(sourceTreeHash, isa, baseline, abi)`
 *   so `znver4` images directly reuse `x86_64-v3-b8g_v1` artifacts with zero duplication.
 * - Microarch-sensitive capabilities (`specialize: true`, hot 5%): hash the full canonical tuple,
 *   sorted feature bitmask, `uarch.tune`, `dispatch.mode`, and codegen flags.
 */
export function computeCasTargetKey(opts: {
  sourceTreeHash: string;
  profile: TargetProfile;
  specialize: boolean;
}): string {
  const { sourceTreeHash, profile, specialize } = opts;
  const h = createHash('sha256');
  if (!specialize) {
    const baseline = profile.isa === 'x86_64'
      ? (parseTargetTuple(profile.id).baselineOrUarch.startsWith('v')
          ? parseTargetTuple(profile.id).baselineOrUarch
          : 'v3')
      : parseTargetTuple(profile.id).baselineOrUarch;
    h.update(['abi-invariant', sourceTreeHash, profile.isa, baseline, profile.abi].join('|'));
  } else {
    const bitmask = formatFeatureBitmask(canonicalFeatureBitmask(profile.features.required));
    const flags = profileToClangFlags(profile).join(' ');
    h.update([
      'specialized',
      sourceTreeHash,
      profile.isa,
      profile.abi,
      bitmask,
      profile.uarch.tune,
      profile.dispatch.mode,
      flags,
    ].join('|'));
  }
  return h.digest('hex');
}

/**
 * Exact bitwise compatibility check matching `abi/kernels/target_caps.h`.
 */
export function isCompatible(cap: TargetCaps, host: TargetCaps): boolean {
  return (
    cap.isa === host.isa &&
    cap.abi === host.abi &&
    (cap.reqFeatureMask & host.featureMask) === cap.reqFeatureMask
  );
}

/**
 * Resolution lattice priority:
 * 1. Exact uarch static match (e.g. `znver4@static`)
 * 2. Highest compatible microarch feature bitmask (popcount descending; `static` beats `dispatch` on tie)
 * 3. Portable dispatch build (`v3@dispatch`)
 */
export function resolveBestArtifact(
  candidates: readonly CasArtifactCandidate[],
  host: TargetCaps,
): CasArtifactCandidate | null {
  const compatible = candidates.filter((c) => isCompatible(c.caps, host));
  if (compatible.length === 0) return null;

  compatible.sort((a, b) => {
    const aExact = Boolean(host.uarch && a.caps.uarch === host.uarch && a.caps.dispatchMode === 'static');
    const bExact = Boolean(host.uarch && b.caps.uarch === host.uarch && b.caps.dispatchMode === 'static');
    if (aExact !== bExact) return aExact ? -1 : 1;

    const aPop = popcountBigInt(a.caps.reqFeatureMask);
    const bPop = popcountBigInt(b.caps.reqFeatureMask);
    if (aPop !== bPop) return bPop - aPop;

    const aStatic = a.caps.dispatchMode === 'static';
    const bStatic = b.caps.dispatchMode === 'static';
    if (aStatic !== bStatic) return aStatic ? -1 : 1;

    return a.profileId.localeCompare(b.profileId);
  });

  return compatible[0]!;
}

export function loadTargetProfiles(dir: string = DEFAULT_PROFILES_DIR): TargetProfile[] {
  const files = readdirSync(dir).filter((f) => f.endsWith('.profile.json')).sort();
  return files.map((f) => {
    const parsed = JSON.parse(readFileSync(join(dir, f), 'utf8')) as TargetProfile;
    if (parsed.$schema !== 'awesome-os/profile/v1') {
      throw new Error(`Invalid profile schema in ${f}: ${String(parsed.$schema)}`);
    }
    parseTargetTuple(parsed.id);
    return parsed;
  });
}

export function profileToCaps(profile: TargetProfile): TargetCaps {
  const mask = canonicalFeatureBitmask(profile.features.required);
  return {
    isa: profile.isa,
    abi: profile.abi,
    reqFeatureMask: mask,
    featureMask: mask,
    uarch: profile.uarch.arch,
    dispatchMode: profile.dispatch.mode,
  };
}
