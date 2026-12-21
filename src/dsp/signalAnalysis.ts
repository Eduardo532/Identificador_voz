import { frequencyToNoteInfo, NoteInfo } from './musicTheory';
import {
  DEFAULT_YIN_MAX_FREQ_HZ,
  DEFAULT_YIN_MIN_FREQ_HZ,
  DEFAULT_YIN_THRESHOLD,
  detectPitchYin,
} from './yin';

export interface AnalysisConfig {
  sampleRate: number;
  noiseGateDbFs?: number;
  minClarity?: number;
  minFreqHz?: number;
  maxFreqHz?: number;
  yinThreshold?: number;
}

export interface PitchFrame {
  timestampMs: number;
  rms: number;
  dbfs: number;
  voiced: boolean;
  rawFrequencyHz: number | null;
  frequencyHz: number | null;
  clarity: number;
  aperiodicity: number;
  note: NoteInfo | null;
  rejectionReason: 'silence' | 'unvoiced' | 'low-clarity' | null;
}

export const DEFAULT_NOISE_GATE_DBFS = -50;
export const DEFAULT_MIN_CLARITY = 0.85;

/** Computes RMS amplitude and decibels relative to full scale (dBFS). */
export function computeRmsAndDbFs(buffer: Float32Array): { rms: number; dbfs: number } {
  if (buffer.length === 0) {
    return { rms: 0, dbfs: -120 };
  }
  let sumSq = 0;
  for (let i = 0; i < buffer.length; i += 1) {
    const sample = buffer[i];
    sumSq += sample * sample;
  }
  const rms = Math.sqrt(sumSq / buffer.length);
  const dbfs = rms > 1e-6 ? 20 * Math.log10(rms) : -120;
  return { rms, dbfs: Math.max(-120, Math.min(0, dbfs)) };
}

/** Computes median of a numeric array without mutating the input. */
export function median(values: number[]): number {
  if (values.length === 0) {
    throw new Error('Cannot compute median of empty array');
  }
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

/**
 * 5-frame temporal median filter that suppresses single-frame pitch jumps
 * while resetting cleanly across silent pauses.
 */
export class TemporalMedianFilter {
  private readonly windowSize: number;
  private readonly maxUnvoicedGap: number;
  private window: number[] = [];
  private unvoicedStreak = 0;

  constructor(windowSize = 5, maxUnvoicedGap = 4) {
    this.windowSize = windowSize;
    this.maxUnvoicedGap = maxUnvoicedGap;
  }

  push(frequencyHz: number | null): number | null {
    if (frequencyHz === null || !Number.isFinite(frequencyHz)) {
      this.unvoicedStreak += 1;
      if (this.unvoicedStreak >= this.maxUnvoicedGap) {
        this.window = [];
      }
      return null;
    }

    this.unvoicedStreak = 0;
    this.window.push(frequencyHz);
    if (this.window.length > this.windowSize) {
      this.window.shift();
    }
    return median(this.window);
  }

  reset(): void {
    this.window = [];
    this.unvoicedStreak = 0;
  }
}

/**
 * Analyzes a single PCM frame with RMS/dBFS noise gate, YIN F0 estimation,
 * clarity filtering, temporal median smoothing, and musical note conversion.
 */
export function analyzeAudioFrame(
  buffer: Float32Array,
  config: AnalysisConfig,
  medianFilter?: TemporalMedianFilter,
  timestampMs = Date.now()
): PitchFrame {
  const {
    sampleRate,
    noiseGateDbFs = DEFAULT_NOISE_GATE_DBFS,
    minClarity = DEFAULT_MIN_CLARITY,
    minFreqHz = DEFAULT_YIN_MIN_FREQ_HZ,
    maxFreqHz = DEFAULT_YIN_MAX_FREQ_HZ,
    yinThreshold = DEFAULT_YIN_THRESHOLD,
  } = config;

  const { rms, dbfs } = computeRmsAndDbFs(buffer);

  if (dbfs < noiseGateDbFs) {
    medianFilter?.push(null);
    return {
      timestampMs,
      rms,
      dbfs,
      voiced: false,
      rawFrequencyHz: null,
      frequencyHz: null,
      clarity: 0,
      aperiodicity: 1,
      note: null,
      rejectionReason: 'silence',
    };
  }

  const yin = detectPitchYin(buffer, {
    sampleRate,
    minFreqHz,
    maxFreqHz,
    threshold: yinThreshold,
  });

  if (yin.frequencyHz === null) {
    medianFilter?.push(null);
    return {
      timestampMs,
      rms,
      dbfs,
      voiced: false,
      rawFrequencyHz: null,
      frequencyHz: null,
      clarity: yin.clarity,
      aperiodicity: yin.aperiodicity,
      note: null,
      rejectionReason: 'unvoiced',
    };
  }

  if (yin.clarity < minClarity) {
    medianFilter?.push(null);
    return {
      timestampMs,
      rms,
      dbfs,
      voiced: false,
      rawFrequencyHz: yin.frequencyHz,
      frequencyHz: null,
      clarity: yin.clarity,
      aperiodicity: yin.aperiodicity,
      note: null,
      rejectionReason: 'low-clarity',
    };
  }

  const smoothedHz = medianFilter ? medianFilter.push(yin.frequencyHz) : yin.frequencyHz;
  const finalHz = smoothedHz ?? yin.frequencyHz;

  return {
    timestampMs,
    rms,
    dbfs,
    voiced: true,
    rawFrequencyHz: yin.frequencyHz,
    frequencyHz: finalHz,
    clarity: yin.clarity,
    aperiodicity: yin.aperiodicity,
    note: frequencyToNoteInfo(finalHz),
    rejectionReason: null,
  };
}
