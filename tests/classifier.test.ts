import { describe, expect, it } from 'vitest';
import { classifyVoiceSession } from '../src/classifier/voiceClassifier';
import { frequencyToNoteInfo, midiToHz } from '../src/dsp/musicTheory';
import { ComfortRating, ExerciseId } from '../src/exercises/exerciseDefinitions';
import { computeExerciseMetrics, ExerciseResult, ExerciseSample } from '../src/exercises/exerciseRunner';

function buildSamplesFromMidis(midis: number[], centsJitter = 4): ExerciseSample[] {
  return midis.map((m, idx) => {
    const jitter = ((idx % 3) - 1) * centsJitter;
    const hz = midiToHz(m + jitter / 100);
    const info = frequencyToNoteInfo(hz);
    return {
      timestampMs: idx * 35,
      frequencyHz: hz,
      midiContinuous: info.midiContinuous,
      midi: info.midi,
      noteName: info.noteName,
      cents: info.cents,
      clarity: 0.96,
      dbfs: -24,
    };
  });
}

function makeFullSession(
  extMidis: number[],
  tessMidis: number[],
  comfortRating: ComfortRating = 'comoda',
  centsJitter = 4
): ExerciseResult[] {
  const ids: ExerciseId[] = [
    'ascending_scale',
    'descending_scale',
    'sustained_note',
    'vocal_extension',
    'comfortable_tessitura',
    'vowel_test',
  ];

  return ids.map((id) => {
    const midis =
      id === 'vocal_extension' || id === 'ascending_scale' || id === 'descending_scale'
        ? extMidis
        : tessMidis;
    const samples = buildSamplesFromMidis(midis, centsJitter);
    const metrics = computeExerciseMetrics(samples, samples.length, 0);
    return {
      exerciseId: id,
      completed: true,
      failedAttemptReason: null,
      comfortRating: id === 'comfortable_tessitura' ? comfortRating : undefined,
      samples,
      metrics,
      updatedAt: Date.now(),
    };
  });
}

function rangeMidis(start: number, end: number, step = 0.5): number[] {
  const out: number[] = [];
  for (let m = start; m <= end; m += step) {
    out.push(m);
  }
  return out;
}

describe('voiceClassifier', () => {
  it('classifies a typical Bajo profile accurately', () => {
    const session = makeFullSession(rangeMidis(40, 62), rangeMidis(44, 56)); // E2-D4 ext, G#2-G#3 tess
    const report = classifyVoiceSession(session);
    expect(report.primaryCandidate.registerId).toBe('bajo');
    expect(report.confidencePct).toBeGreaterThanOrEqual(65);
    expect(report.isAmbiguous).toBe(false);
  });

  it('classifies a typical Tenor profile accurately', () => {
    const session = makeFullSession(rangeMidis(48, 72), rangeMidis(53, 67)); // C3-C5 ext, F3-G4 tess
    const report = classifyVoiceSession(session);
    expect(report.primaryCandidate.registerId).toBe('tenor');
    expect(report.confidencePct).toBeGreaterThanOrEqual(65);
  });

  it('classifies a typical Mezzosoprano profile accurately', () => {
    const session = makeFullSession(rangeMidis(57, 81), rangeMidis(61, 75)); // A3-A5 ext, C#4-D#5 tess
    const report = classifyVoiceSession(session);
    expect(report.primaryCandidate.registerId).toBe('mezzosoprano');
    expect(report.confidencePct).toBeGreaterThanOrEqual(60);
  });

  it('classifies a typical Soprano profile accurately', () => {
    const session = makeFullSession(rangeMidis(60, 84), rangeMidis(65, 80)); // C4-C6 ext, F4-G#5 tess
    const report = classifyVoiceSession(session);
    expect(report.primaryCandidate.registerId).toBe('soprano');
    expect(report.confidencePct).toBeGreaterThanOrEqual(65);
  });

  it('flags ambiguous or incomplete sessions with low confidence transparently', () => {
    // Only 2 exercises completed in an overlapping zone (between contralto and contratenor)
    const partial: ExerciseResult[] = makeFullSession(
      rangeMidis(54, 72),
      rangeMidis(58, 69),
      'algo_exigente',
      30
    ).slice(0, 2);

    const report = classifyVoiceSession(partial);
    expect(report.isAmbiguous).toBe(true);
    expect(report.confidencePct).toBeLessThan(60);
    expect(report.ambiguityReason).not.toBeNull();
    expect(report.topCandidates.length).toBeGreaterThanOrEqual(2);
  });
});
