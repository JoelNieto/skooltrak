/**
 * Minimum tap-target size is 44px. Layout can measure a hair under (e.g. 43.99997) due to
 * sub-pixel rounding, so assert against this floor instead of 44 exactly.
 */
export const MIN_TAP_TARGET = 43.5;
