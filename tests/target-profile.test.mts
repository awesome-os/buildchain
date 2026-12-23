import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canonicalFeatureBitmask,
  computeCasTargetKey,
  isCompatible,
  loadTargetProfiles,
  profileToCaps,
  profileToClangFlags,
  resolveBestArtifact,
  type CasArtifactCandidate,
} from '../buildchain/toolchain/target-profile.mts';

test('buildchain target profiles normalize aliases, separate 2-tier CAS keys, and resolve via bitwise lattice', () => {
  const profiles = loadTargetProfiles();
  assert.equal(profiles.length, 5);

  const byId = new Map(profiles.map((p) => [p.id, p]));
  const v3 = byId.get('x86_64-v3-b8g_v1@dispatch')!;
  const zen4 = byId.get('x86_64-znver4-b8g_v1@static')!;
  const zen5 = byId.get('x86_64-znver5-b8g_v1@static')!;
  const arm = byId.get('aarch64-v9a-b8g_v1@dispatch')!;
  const rv = byId.get('riscv64-rva23-b8g_v1@static')!;
  assert.ok(v3 && zen4 && zen5 && arm && rv);

  assert.equal(
    canonicalFeatureBitmask(['znver4']),
    canonicalFeatureBitmask(zen4.features.required),
  );

  const srcHash = 'abc123deadbeef';
  assert.equal(
    computeCasTargetKey({ sourceTreeHash: srcHash, profile: v3, specialize: false }),
    computeCasTargetKey({ sourceTreeHash: srcHash, profile: zen4, specialize: false }),
  );
  assert.notEqual(
    computeCasTargetKey({ sourceTreeHash: srcHash, profile: v3, specialize: true }),
    computeCasTargetKey({ sourceTreeHash: srcHash, profile: zen4, specialize: true }),
  );

  const zen4Flags = profileToClangFlags(zen4);
  assert.ok(zen4Flags.includes('-march=znver4'));
  assert.ok(zen4Flags.includes('-DAWESOME_DISPATCH_STATIC=1'));

  const candidates: CasArtifactCandidate[] = [v3, zen4, zen5, arm].map((p) => ({
    profileId: p.id,
    casKey: computeCasTargetKey({ sourceTreeHash: srcHash, profile: p, specialize: true }),
    caps: profileToCaps(p),
  }));

  assert.equal(isCompatible(profileToCaps(zen5), profileToCaps(zen4)), false);
  assert.equal(resolveBestArtifact(candidates, profileToCaps(zen4))?.profileId, 'x86_64-znver4-b8g_v1@static');
  assert.equal(resolveBestArtifact(candidates, profileToCaps(v3))?.profileId, 'x86_64-v3-b8g_v1@dispatch');
  assert.equal(resolveBestArtifact(candidates, profileToCaps(zen5))?.profileId, 'x86_64-znver5-b8g_v1@static');
});
