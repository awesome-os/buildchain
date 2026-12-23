/*
 * abi/kernels/target_caps.h
 * Bitwise compatibility check for Awesome-OS CAS target profile resolution.
 */
#ifndef AWESOME_OS_TARGET_CAPS_H
#define AWESOME_OS_TARGET_CAPS_H

#include <stdint.h>

typedef struct TargetCaps {
  uint32_t isa;
  uint32_t abi;
  uint64_t req_feature_mask;
  uint64_t feature_mask;
} TargetCaps;

static inline int is_compatible(const TargetCaps *cap, const TargetCaps *host) {
  return (cap->isa == host->isa) &&
         (cap->abi == host->abi) &&
         ((cap->req_feature_mask & host->feature_mask) == cap->req_feature_mask);
}

#endif /* AWESOME_OS_TARGET_CAPS_H */
