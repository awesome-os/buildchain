/**
 * @file infra/toolchain/plane-guard.mts
 * @description Mechanical 4-plane import-rule enforcer for CI and AI agents.
 *
 * Rules:
 *   abi/     -> nothing allowed (pure definitions)
 *   bus/     -> abi/bus/, arch/ only
 *   drivers/ -> abi/bus/, abi/classes/, abi/bind/ only (never other drivers/)
 *   core/    -> abi/classes/ only
 *   policy/  -> core/, abi/bind/ only
 */

export type OsLayer = 'abi' | 'bus' | 'drivers' | 'core' | 'policy' | 'arch' | 'platform' | 'boot' | 'toolchain' | 'products' | 'docs';

export interface ImportViolation {
  fromPath: string;
  toPath: string;
  reason: string;
}

function norm(p: string): string {
  return p.replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');
}

function topZone(p: string): string {
  return norm(p).split('/')[0] ?? '';
}

function driverName(p: string): string {
  const parts = norm(p).split('/');
  return parts.length >= 3 ? `${parts[1]}/${parts[2]}` : (parts[1] ?? '');
}

/**
 * Checks whether a single import from `fromPath` to `toPath` obeys the 4-plane rules.
 */
export function checkPlaneImport(fromPath: string, toPath: string): ImportViolation | null {
  const from = norm(fromPath);
  const to = norm(toPath);
  const fromZ = topZone(from);
  const toZ = topZone(to);

  if (fromZ === 'abi') {
    if (toZ !== 'abi') {
      return { fromPath: from, toPath: to, reason: 'abi/ must have zero dependencies on other layers' };
    }
    return null;
  }

  if (fromZ === 'bus') {
    if (toZ === 'bus' || toZ === 'arch' || to.startsWith('abi/bus/')) return null;
    return { fromPath: from, toPath: to, reason: 'bus/ may only import abi/bus/ or arch/ (never drivers/, core/, policy/)' };
  }

  if (fromZ === 'drivers') {
    if (to.startsWith('abi/bus/') || to.startsWith('abi/classes/') || to.startsWith('abi/bind/')) return null;
    if (toZ === 'drivers' && driverName(from) === driverName(to)) return null;
    if (toZ === 'drivers') {
      return { fromPath: from, toPath: to, reason: 'drivers/ may not import other drivers/' };
    }
    return { fromPath: from, toPath: to, reason: 'drivers/ may only import abi/bus/, abi/classes/, or abi/bind/' };
  }

  if (fromZ === 'core') {
    if (toZ === 'core' || to.startsWith('abi/classes/')) return null;
    return { fromPath: from, toPath: to, reason: 'core/ may only import abi/classes/ (never bus/, drivers/, arch/, platform/)' };
  }

  if (fromZ === 'policy') {
    if (toZ === 'policy' || toZ === 'core' || to.startsWith('abi/bind/')) return null;
    return { fromPath: from, toPath: to, reason: 'policy/ may only import core/ control interfaces or abi/bind/ (never bus/, drivers/)' };
  }

  return null;
}

export function auditPlaneImports(edges: ReadonlyArray<{ from: string; to: string }>): ImportViolation[] {
  const violations: ImportViolation[] = [];
  for (const e of edges) {
    const v = checkPlaneImport(e.from, e.to);
    if (v) violations.push(v);
  }
  return violations;
}
