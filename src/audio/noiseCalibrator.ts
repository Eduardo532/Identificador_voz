export interface CalibrationResult {
  ambientAvgDbFs: number;
  ambientPeakDbFs: number;
  recommendedGateDbFs: number;
  sampleCount: number;
}

/**
 * Computes a robust noise gate threshold from 2 seconds of ambient dBFS readings.
 */
export function computeNoiseGateFromSamples(dbfsSamples: number[]): CalibrationResult {
  if (dbfsSamples.length === 0) {
    return {
      ambientAvgDbFs: -60,
      ambientPeakDbFs: -56,
      recommendedGateDbFs: -50,
      sampleCount: 0,
    };
  }
  const sorted = [...dbfsSamples].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const avg = sum / sorted.length;
  const p90Idx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.9));
  const peak = sorted[p90Idx];
  // Set gate 6 dB above the 90th-percentile ambient noise floor, clamped to practical range
  const recommended = Math.max(-62, Math.min(-26, Math.round(peak + 6)));

  return {
    ambientAvgDbFs: avg,
    ambientPeakDbFs: peak,
    recommendedGateDbFs: recommended,
    sampleCount: dbfsSamples.length,
  };
}
