export interface YinConfig {
  sampleRate: number;
  minFreqHz?: number;
  maxFreqHz?: number;
  threshold?: number;
}

export interface YinResult {
  frequencyHz: number | null;
  clarity: number;
  aperiodicity: number;
  tau: number | null;
}

export const DEFAULT_YIN_MIN_FREQ_HZ = 60;
export const DEFAULT_YIN_MAX_FREQ_HZ = 1300;
export const DEFAULT_YIN_THRESHOLD = 0.15;

/**
 * Computes the YIN difference function d(tau) and cumulative mean normalized
 * difference function d'(tau) over a single PCM frame.
 */
export function computeYinCmndf(
  buffer: Float32Array,
  maxTau: number,
  integrationWindow: number
): Float32Array {
  const cmndf = new Float32Array(maxTau + 1);
  cmndf[0] = 1;

  let runningSum = 0;
  for (let tau = 1; tau <= maxTau; tau += 1) {
    let diffSum = 0;
    for (let j = 0; j < integrationWindow; j += 1) {
      const delta = buffer[j] - buffer[j + tau];
      diffSum += delta * delta;
    }
    runningSum += diffSum;
    cmndf[tau] = runningSum > 0 ? (diffSum * tau) / runningSum : 1;
  }

  return cmndf;
}

/**
 * Parabolic interpolation around local minimum tau in CMNDF for sub-sample precision.
 */
function parabolicInterpolate(cmndf: Float32Array, tau: number): number {
  if (tau <= 1 || tau >= cmndf.length - 1) {
    return tau;
  }
  const s0 = cmndf[tau - 1];
  const s1 = cmndf[tau];
  const s2 = cmndf[tau + 1];
  const denominator = 2 * (s0 - 2 * s1 + s2);
  if (Math.abs(denominator) < 1e-12) {
    return tau;
  }
  const shift = (s0 - s2) / denominator;
  const clampedShift = Math.max(-0.5, Math.min(0.5, shift));
  return tau + clampedShift;
}

/**
 * Detects fundamental frequency (F0) on a Float32Array PCM frame using the complete YIN algorithm:
 * 1) Difference function d(tau)
 * 2) Cumulative Mean Normalized Difference Function d'(tau)
 * 3) First local minimum below absolute threshold restricted to vocal range (60-1300 Hz)
 *    with harmonic-lock guard for extreme overtone dominance
 * 4) Parabolic interpolation
 */
export function detectPitchYin(buffer: Float32Array, config: YinConfig): YinResult {
  const {
    sampleRate,
    minFreqHz = DEFAULT_YIN_MIN_FREQ_HZ,
    maxFreqHz = DEFAULT_YIN_MAX_FREQ_HZ,
    threshold = DEFAULT_YIN_THRESHOLD,
  } = config;

  if (buffer.length < 128 || sampleRate <= 0) {
    return { frequencyHz: null, clarity: 0, aperiodicity: 1, tau: null };
  }

  // Ensure integration window leaves room for maxTau lags
  const desiredMaxTau = Math.ceil(sampleRate / minFreqHz);
  const halfLen = Math.floor(buffer.length / 2);
  const maxTau = Math.min(desiredMaxTau, buffer.length - 2, halfLen);
  const integrationWindow = Math.min(halfLen, buffer.length - maxTau - 1);
  const minTau = Math.max(2, Math.floor(sampleRate / maxFreqHz));

  if (integrationWindow < 32 || minTau >= maxTau) {
    return { frequencyHz: null, clarity: 0, aperiodicity: 1, tau: null };
  }

  const cmndf = computeYinCmndf(buffer, maxTau, integrationWindow);

  // Step 3: Find first local minimum below absolute threshold inside vocal range
  let candidateTau: number | null = null;
  let globalMinVal = cmndf[minTau];

  for (let tau = minTau; tau <= maxTau; tau += 1) {
    if (cmndf[tau] < globalMinVal) {
      globalMinVal = cmndf[tau];
    }
    if (cmndf[tau] < threshold) {
      while (tau + 1 <= maxTau && cmndf[tau + 1] < cmndf[tau]) {
        tau += 1;
      }
      candidateTau = tau;
      break;
    }
  }

  if (candidateTau === null) {
    const aperiodicity = Math.max(0, Math.min(1, globalMinVal));
    return {
      frequencyHz: null,
      clarity: 1 - aperiodicity,
      aperiodicity,
      tau: null,
    };
  }

  // Guard against extreme 2nd/3rd harmonic dominance (when harmonic amplitude >> F0):
  // If candidateTau does not already have near-zero error and a subharmonic multiple (2x or 3x)
  // within vocal range exhibits a dramatically deeper minimum, prefer the true fundamental period.
  if (cmndf[candidateTau] > 0.03) {
    for (const mult of [2, 3]) {
      const targetCenter = candidateTau * mult;
      if (targetCenter >= minTau && targetCenter <= maxTau) {
        const searchRadius = Math.max(2, Math.round(targetCenter * 0.04));
        const lo = Math.max(minTau, targetCenter - searchRadius);
        const hi = Math.min(maxTau, targetCenter + searchRadius);
        let bestTau = targetCenter;
        let bestVal = cmndf[targetCenter];
        for (let t = lo; t <= hi; t += 1) {
          if (cmndf[t] < bestVal) {
            bestVal = cmndf[t];
            bestTau = t;
          }
        }
        if (bestVal < cmndf[candidateTau] * 0.25 && bestVal < 0.05) {
          candidateTau = bestTau;
          break;
        }
      }
    }
  }

  // Step 4: Parabolic interpolation
  const refinedTau = parabolicInterpolate(cmndf, candidateTau);
  const frequencyHz = sampleRate / refinedTau;
  const aperiodicity = Math.max(0, Math.min(1, cmndf[candidateTau]));
  const clarity = 1 - aperiodicity;

  if (frequencyHz < minFreqHz || frequencyHz > maxFreqHz) {
    return {
      frequencyHz: null,
      clarity,
      aperiodicity,
      tau: null,
    };
  }

  return {
    frequencyHz,
    clarity,
    aperiodicity,
    tau: refinedTau,
  };
}
