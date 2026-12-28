// Where the radial tables have their values: evenly spaced in the logarithm of the distance, in bohr.
export const FIRST = 1e-4, SAMPLES = 224, STEP = Math.log(40 / FIRST) / (SAMPLES - 1);
/** Metres. CODATA 2022. */
export const BOHR = 5.29177210544e-11;
