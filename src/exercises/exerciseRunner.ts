import { frequencyToNoteInfo } from '../dsp/musicTheory';
import { PitchFrame } from '../dsp/signalAnalysis';
import {
  ComfortRating,
  ExerciseId,
  getExerciseById,
  VOWEL_LIST,
  VowelSymbol,
} from './exerciseDefinitions';

export interface ExerciseSample {
  timestampMs: number;
  frequencyHz: number;
  midiContinuous: number;
  midi: number;
  noteName: string;
  cents: number;
  clarity: number;
  dbfs: number;
  vowel?: VowelSymbol;
}

export interface VowelStats {
  vowel: VowelSymbol;
  sampleCount: number;
  medianHz: number | null;
  centsStdDev: number | null;
  inTunePct: number | null;
}

export interface ExerciseMetrics {
  sampleCount: number;
  totalFrames: number;
  noisyRejectedCount: number;
  voicedDurationSec: number;
  minHz: number | null;
  maxHz: number | null;
  medianHz: number | null;
  p20Hz: number | null;
  p80Hz: number | null;
  minNote: string | null;
  maxNote: string | null;
  medianNote: string | null;
  centsStdDev: number | null;
  inTunePct: number | null; // % within +-25 cents
  meanClarity: number;
  vowelStats?: VowelStats[];
}

export interface ExerciseResult {
  exerciseId: ExerciseId;
  completed: boolean;
  failedAttemptReason: string | null;
  comfortRating?: ComfortRating;
  samples: ExerciseSample[];
  metrics: ExerciseMetrics;
  updatedAt: number;
}

export function percentile(sortedValues: number[], p01: number): number {
  if (sortedValues.length === 0) return 0;
  const idx = (sortedValues.length - 1) * Math.max(0, Math.min(1, p01));
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sortedValues[lo];
  const weight = idx - lo;
  return sortedValues[lo] * (1 - weight) + sortedValues[hi] * weight;
}

export function computeExerciseMetrics(samples: ExerciseSample[], totalFrames: number, noisyRejectedCount: number): ExerciseMetrics {
  if (samples.length === 0) {
    return {
      sampleCount: 0,
      totalFrames,
      noisyRejectedCount,
      voicedDurationSec: 0,
      minHz: null,
      maxHz: null,
      medianHz: null,
      p20Hz: null,
      p80Hz: null,
      minNote: null,
      maxNote: null,
      medianNote: null,
      centsStdDev: null,
      inTunePct: null,
      meanClarity: 0,
    };
  }

  const freqs = samples.map((s) => s.frequencyHz).sort((a, b) => a - b);
  const centsArr = samples.map((s) => s.cents);
  const meanCents = centsArr.reduce((acc, c) => acc + c, 0) / centsArr.length;
  const variance =
    centsArr.reduce((acc, c) => acc + (c - meanCents) ** 2, 0) / centsArr.length;
  const centsStdDev = Math.sqrt(variance);
  const inTuneCount = centsArr.filter((c) => Math.abs(c) <= 25).length;
  const inTunePct = (inTuneCount / centsArr.length) * 100;

  const minHz = freqs[0];
  const maxHz = freqs[freqs.length - 1];
  const medianHz = percentile(freqs, 0.5);
  const p20Hz = percentile(freqs, 0.2);
  const p80Hz = percentile(freqs, 0.8);
  const meanClarity = samples.reduce((acc, s) => acc + s.clarity, 0) / samples.length;

  const spanSec =
    samples.length >= 2
      ? Math.max(0.1, (samples[samples.length - 1].timestampMs - samples[0].timestampMs) / 1000)
      : 0.05;
  // Approximate active voiced time based on frame density (~25-45 ms/frame)
  const voicedDurationSec = Math.min(spanSec, samples.length * 0.035);

  let vowelStats: VowelStats[] | undefined;
  if (samples.some((s) => s.vowel !== undefined)) {
    vowelStats = VOWEL_LIST.map((vowel) => {
      const subset = samples.filter((s) => s.vowel === vowel);
      if (subset.length === 0) {
        return {
          vowel,
          sampleCount: 0,
          medianHz: null,
          centsStdDev: null,
          inTunePct: null,
        };
      }
      const vFreqs = subset.map((s) => s.frequencyHz).sort((a, b) => a - b);
      const vCents = subset.map((s) => s.cents);
      const vMean = vCents.reduce((a, b) => a + b, 0) / vCents.length;
      const vStd = Math.sqrt(
        vCents.reduce((a, b) => a + (b - vMean) ** 2, 0) / vCents.length
      );
      const vInTune = (vCents.filter((c) => Math.abs(c) <= 25).length / vCents.length) * 100;
      return {
        vowel,
        sampleCount: subset.length,
        medianHz: percentile(vFreqs, 0.5),
        centsStdDev: vStd,
        inTunePct: vInTune,
      };
    });
  }

  return {
    sampleCount: samples.length,
    totalFrames,
    noisyRejectedCount,
    voicedDurationSec,
    minHz,
    maxHz,
    medianHz,
    p20Hz,
    p80Hz,
    minNote: frequencyToNoteInfo(minHz).noteName,
    maxNote: frequencyToNoteInfo(maxHz).noteName,
    medianNote: frequencyToNoteInfo(medianHz).noteName,
    centsStdDev,
    inTunePct,
    meanClarity,
    vowelStats,
  };
}

/**
 * Evaluates whether an exercise recording has enough clean voiced samples
 * or if the user should be prompted to repeat due to noise or sparse input.
 */
export function evaluateAttemptValidity(
  exerciseId: ExerciseId,
  metrics: ExerciseMetrics,
  samples: ExerciseSample[]
): string | null {
  const def = getExerciseById(exerciseId);

  if (metrics.sampleCount < def.minVoicedFrames) {
    return `Se capturaron pocas muestras vocales válidas (${metrics.sampleCount} de ${def.minVoicedFrames} mínimas). Repite cantando un poco más cerca del micrófono.`;
  }

  const nonSilentFrames = metrics.sampleCount + metrics.noisyRejectedCount;
  if (nonSilentFrames > 20 && metrics.sampleCount / nonSilentFrames < 0.25) {
    return 'Se detectó demasiado ruido ambiental o señal inestable frente a voz clara. Prueba recalibrar el ruido o repetir en un lugar más silencioso.';
  }

  if (exerciseId === 'sustained_note' && metrics.voicedDurationSec < 2.0) {
    return 'La nota sostenida fue demasiado breve. Intenta mantener una vocal estable al menos 3–4 segundos.';
  }

  if (exerciseId === 'vowel_test') {
    const coveredVowels = new Set(samples.map((s) => s.vowel).filter(Boolean)).size;
    if (coveredVowels < 3) {
      return `Solo se registraron ${coveredVowels} vocales. Intenta vocalizar al menos 3 a 5 vocales (A, E, I, O, U) para un análisis completo.`;
    }
  }

  return null;
}

/**
 * Stateful recorder for an active guided exercise.
 */
export class ActiveExerciseRecorder {
  readonly exerciseId: ExerciseId;
  private samples: ExerciseSample[] = [];
  private totalFrames = 0;
  private noisyRejectedCount = 0;
  private currentVowel: VowelSymbol = 'A';
  private sustainedActiveMs = 0;
  private lastVoicedTs: number | null = null;

  constructor(exerciseId: ExerciseId) {
    this.exerciseId = exerciseId;
  }

  setVowel(vowel: VowelSymbol): void {
    this.currentVowel = vowel;
  }

  getSustainedSeconds(): number {
    return this.sustainedActiveMs / 1000;
  }

  getSampleCount(): number {
    return this.samples.length;
  }

  getSamples(): ExerciseSample[] {
    return this.samples;
  }

  ingestFrame(frame: PitchFrame): void {
    this.totalFrames += 1;

    if (!frame.voiced || !frame.frequencyHz || !frame.note) {
      if (frame.rejectionReason === 'low-clarity' || frame.rejectionReason === 'unvoiced') {
        this.noisyRejectedCount += 1;
      }
      this.lastVoicedTs = null;
      return;
    }

    if (this.lastVoicedTs !== null) {
      const dt = Math.min(150, Math.max(0, frame.timestampMs - this.lastVoicedTs));
      this.sustainedActiveMs += dt;
    }
    this.lastVoicedTs = frame.timestampMs;

    this.samples.push({
      timestampMs: frame.timestampMs,
      frequencyHz: frame.frequencyHz,
      midiContinuous: frame.note.midiContinuous,
      midi: frame.note.midi,
      noteName: frame.note.noteName,
      cents: frame.note.cents,
      clarity: frame.clarity,
      dbfs: frame.dbfs,
      vowel: this.exerciseId === 'vowel_test' ? this.currentVowel : undefined,
    });
  }

  finalize(comfortRating?: ComfortRating): ExerciseResult {
    const metrics = computeExerciseMetrics(
      this.samples,
      this.totalFrames,
      this.noisyRejectedCount
    );
    const failedReason = evaluateAttemptValidity(this.exerciseId, metrics, this.samples);

    return {
      exerciseId: this.exerciseId,
      completed: failedReason === null,
      failedAttemptReason: failedReason,
      comfortRating,
      samples: [...this.samples],
      metrics,
      updatedAt: Date.now(),
    };
  }
}
