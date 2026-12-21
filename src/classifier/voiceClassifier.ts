import { frequencyToNoteInfo, hzToMidi, midiToHz, midiToNoteParts } from '../dsp/musicTheory';
import { ExerciseId } from '../exercises/exerciseDefinitions';
import { ExerciseResult, ExerciseSample, percentile } from '../exercises/exerciseRunner';
import { formatMidiRange, RegisterId, VOCAL_REGISTERS, VocalRegisterProfile } from './vocalRegisters';

export interface RegisterScoreBreakdown {
  registerId: RegisterId;
  name: string;
  group: 'Masculina' | 'Femenina';
  totalScore: number; // 0..100
  tessituraScore: number; // 0..100 (weight 55%)
  extensionScore: number; // 0..100 (weight 20%)
  stabilityScore: number; // 0..100 (weight 15%)
  passaggioScore: number; // 0..100 (weight 10%)
  typicalTessitura: string;
  typicalExtension: string;
}

export interface StableNoteSummary {
  noteName: string;
  latinName: string;
  midi: number;
  frequencyHz: number;
  sampleCount: number;
  centsStdDev: number;
  inTunePct: number;
}

export interface VoiceClassificationReport {
  timestamp: number;
  isOrientativeDisclaimer: string;
  primaryCandidate: RegisterScoreBreakdown;
  topCandidates: RegisterScoreBreakdown[];
  allScores: RegisterScoreBreakdown[];
  confidencePct: number;
  isAmbiguous: boolean;
  ambiguityReason: string | null;
  completedExercisesCount: number;
  totalExercisesCount: number;
  totalSamples: number;
  extension: {
    minHz: number;
    maxHz: number;
    minMidi: number;
    maxMidi: number;
    minNote: string;
    maxNote: string;
    semitonesSpan: number;
  };
  comfortableTessitura: {
    minHz: number;
    maxHz: number;
    centerHz: number;
    minMidi: number;
    maxMidi: number;
    centerMidi: number;
    minNote: string;
    maxNote: string;
    centerNote: string;
  };
  estimatedTransitionZone: {
    minMidi: number;
    maxMidi: number;
    label: string;
  };
  stabilityMetrics: {
    overallCentsStdDev: number;
    overallInTunePct: number;
    meanClarity: number;
    mostStableNotes: StableNoteSummary[];
  };
  recommendations: string[];
}

function intervalOverlapRatio(aMin: number, aMax: number, bMin: number, bMax: number): number {
  const interMin = Math.max(aMin, bMin);
  const interMax = Math.min(aMax, bMax);
  if (interMax <= interMin) return 0;
  const intersection = interMax - interMin;
  const union = Math.max(aMax, bMax) - Math.min(aMin, bMin);
  return union > 0 ? intersection / union : 0;
}

function containmentRatio(innerMin: number, innerMax: number, outerMin: number, outerMax: number): number {
  const innerLen = Math.max(1, innerMax - innerMin);
  const interMin = Math.max(innerMin, outerMin);
  const interMax = Math.min(innerMax, outerMax);
  if (interMax <= interMin) return 0;
  return (interMax - interMin) / innerLen;
}

function gaussianScore(distanceSemitones: number, sigmaSemitones: number): number {
  return Math.exp(-0.5 * (distanceSemitones / sigmaSemitones) ** 2);
}

function collectWeightedComfortableMidis(results: ExerciseResult[]): number[] {
  const comfortablePreferred: ExerciseId[] = ['comfortable_tessitura', 'sustained_note', 'vowel_test'];
  const weightedMidis: number[] = [];

  for (const res of results) {
    if (res.samples.length === 0) continue;

    if (comfortablePreferred.includes(res.exerciseId)) {
      let repeatWeight = 2;
      if (res.exerciseId === 'comfortable_tessitura') {
        if (res.comfortRating === 'forzada') {
          repeatWeight = 1; // down-weight strained attempts
        } else if (res.comfortRating === 'comoda') {
          repeatWeight = 3;
        }
      }
      for (const s of res.samples) {
        for (let w = 0; w < repeatWeight; w += 1) {
          weightedMidis.push(s.midiContinuous);
        }
      }
    } else {
      // For scale / extension exercises, keep only central 25th-75th percentile band
      const sorted = res.samples.map((s) => s.midiContinuous).sort((a, b) => a - b);
      const lo = percentile(sorted, 0.25);
      const hi = percentile(sorted, 0.75);
      for (const m of sorted) {
        if (m >= lo && m <= hi) {
          weightedMidis.push(m);
        }
      }
    }
  }

  return weightedMidis.sort((a, b) => a - b);
}

function computeMostStableNotes(samples: ExerciseSample[]): StableNoteSummary[] {
  const byMidi = new Map<number, ExerciseSample[]>();
  for (const s of samples) {
    const arr = byMidi.get(s.midi) ?? [];
    arr.push(s);
    byMidi.set(s.midi, arr);
  }

  const summaries: StableNoteSummary[] = [];
  for (const [midi, list] of byMidi.entries()) {
    if (list.length < 4) continue;
    const meanCents = list.reduce((a, s) => a + s.cents, 0) / list.length;
    const variance = list.reduce((a, s) => a + (s.cents - meanCents) ** 2, 0) / list.length;
    const std = Math.sqrt(variance);
    const inTunePct = (list.filter((s) => Math.abs(s.cents) <= 25).length / list.length) * 100;
    const parts = midiToNoteParts(midi);
    summaries.push({
      noteName: parts.noteName,
      latinName: parts.latinName,
      midi,
      frequencyHz: midiToHz(midi),
      sampleCount: list.length,
      centsStdDev: std,
      inTunePct,
    });
  }

  return summaries
    .sort((a, b) => {
      const scoreA = a.inTunePct - a.centsStdDev * 1.4 + Math.min(20, a.sampleCount * 0.4);
      const scoreB = b.inTunePct - b.centsStdDev * 1.4 + Math.min(20, b.sampleCount * 0.4);
      return scoreB - scoreA;
    })
    .slice(0, 5);
}

function scoreRegister(
  reg: VocalRegisterProfile,
  userExtMin: number,
  userExtMax: number,
  userTessMin: number,
  userTessMax: number,
  userTessCenter: number,
  userTransitionCenter: number,
  comfortableSamples: ExerciseSample[],
  overallInTunePct: number
): RegisterScoreBreakdown {
  // 1. Comfortable Tessitura Affinity (55%)
  const regTessCenter = (reg.tessituraMinMidi + reg.tessituraMaxMidi) / 2;
  const centerProx = gaussianScore(Math.abs(userTessCenter - regTessCenter), 3.3);
  const tessIoU = intervalOverlapRatio(
    userTessMin,
    userTessMax,
    reg.tessituraMinMidi,
    reg.tessituraMaxMidi
  );
  const tessContain = containmentRatio(
    userTessMin,
    userTessMax,
    reg.tessituraMinMidi,
    reg.tessituraMaxMidi
  );
  const tessituraScore = 100 * (0.58 * centerProx + 0.24 * tessIoU + 0.18 * tessContain);

  // 2. Total Extension Overlap (20%)
  const extIoU = intervalOverlapRatio(
    userExtMin,
    userExtMax,
    reg.extensionMinMidi,
    reg.extensionMaxMidi
  );
  const extContain = containmentRatio(
    userExtMin,
    userExtMax,
    reg.extensionMinMidi,
    reg.extensionMaxMidi
  );
  const regExtCenter = (reg.extensionMinMidi + reg.extensionMaxMidi) / 2;
  const userExtCenter = (userExtMin + userExtMax) / 2;
  const extCenterProx = gaussianScore(Math.abs(userExtCenter - regExtCenter), 4.2);
  const extensionScore = 100 * (0.45 * extIoU + 0.3 * extContain + 0.25 * extCenterProx);

  // 3. Stability & Sustainable Capacity inside Register (15%)
  let insideComfortableCount = 0;
  for (const s of comfortableSamples) {
    if (s.midiContinuous >= reg.tessituraMinMidi - 1 && s.midiContinuous <= reg.tessituraMaxMidi + 1) {
      insideComfortableCount += 1;
    }
  }
  const insideRatio =
    comfortableSamples.length > 0 ? insideComfortableCount / comfortableSamples.length : 0;
  const stabilityQuality = Math.min(1, overallInTunePct / 85);
  const stabilityScore = 100 * (0.65 * insideRatio + 0.35 * insideRatio * stabilityQuality);

  // 4. Transition / Passaggio & Boundary Alignment (10%)
  const regPassCenter = (reg.passaggioMinMidi + reg.passaggioMaxMidi) / 2;
  const passProx = gaussianScore(Math.abs(userTransitionCenter - regPassCenter), 3.0);
  const lowOverflow = Math.max(0, reg.extensionMinMidi - userExtMin);
  const highOverflow = Math.max(0, userExtMax - reg.extensionMaxMidi);
  const boundaryPenalty = Math.exp(-0.08 * (lowOverflow + highOverflow));
  const passaggioScore = 100 * (0.65 * passProx + 0.35 * boundaryPenalty);

  const totalScore =
    0.55 * tessituraScore +
    0.2 * extensionScore +
    0.15 * stabilityScore +
    0.1 * passaggioScore;

  return {
    registerId: reg.id,
    name: reg.name,
    group: reg.group,
    totalScore,
    tessituraScore,
    extensionScore,
    stabilityScore,
    passaggioScore,
    typicalTessitura: formatMidiRange(reg.tessituraMinMidi, reg.tessituraMaxMidi),
    typicalExtension: formatMidiRange(reg.extensionMinMidi, reg.extensionMaxMidi),
  };
}

/**
 * Classifies a voice session across the 7 standard registers using robust percentiles
 * and explicit weighted scoring (55% tessitura, 20% extension, 15% stability, 10% passaggio).
 */
export function classifyVoiceSession(results: ExerciseResult[]): VoiceClassificationReport {
  const allSamples = results.flatMap((r) => r.samples);
  if (allSamples.length < 5) {
    throw new Error('Se necesitan más muestras vocales válidas para generar una clasificación.');
  }

  const allMidisSorted = allSamples.map((s) => s.midiContinuous).sort((a, b) => a - b);
  // Robust 3rd and 97th percentiles for total vocal extension
  const userExtMinMidi = percentile(allMidisSorted, 0.03);
  const userExtMaxMidi = percentile(allMidisSorted, 0.97);

  // Robust 20th and 80th percentiles for comfortable tessitura
  const comfortableWeighted = collectWeightedComfortableMidis(results);
  const tessSource = comfortableWeighted.length >= 5 ? comfortableWeighted : allMidisSorted;
  const userTessMinMidi = percentile(tessSource, 0.2);
  const userTessMaxMidi = percentile(tessSource, 0.8);
  const userTessCenterMidi = percentile(tessSource, 0.5);

  // Estimate transition/passaggio center around upper boundary of comfortable tessitura (p78-p88)
  const userTransitionMin = Math.round(percentile(allMidisSorted, 0.72));
  const userTransitionMax = Math.round(percentile(allMidisSorted, 0.86));
  const userTransitionCenter = (userTransitionMin + userTransitionMax) / 2;

  // Stability metrics
  const centsArr = allSamples.map((s) => s.cents);
  const meanCents = centsArr.reduce((a, b) => a + b, 0) / centsArr.length;
  const centsStdDev = Math.sqrt(
    centsArr.reduce((a, c) => a + (c - meanCents) ** 2, 0) / centsArr.length
  );
  const inTunePct = (centsArr.filter((c) => Math.abs(c) <= 25).length / centsArr.length) * 100;
  const meanClarity = allSamples.reduce((a, s) => a + s.clarity, 0) / allSamples.length;
  const mostStableNotes = computeMostStableNotes(allSamples);

  const comfortableSamples = results
    .filter((r) => ['comfortable_tessitura', 'sustained_note', 'vowel_test'].includes(r.exerciseId))
    .flatMap((r) => r.samples);
  const stabilityRefSamples = comfortableSamples.length >= 5 ? comfortableSamples : allSamples;

  const scored = VOCAL_REGISTERS.map((reg) =>
    scoreRegister(
      reg,
      userExtMinMidi,
      userExtMaxMidi,
      userTessMinMidi,
      userTessMaxMidi,
      userTessCenterMidi,
      userTransitionCenter,
      stabilityRefSamples,
      inTunePct
    )
  ).sort((a, b) => b.totalScore - a.totalScore);

  const primary = scored[0];
  const secondary = scored[1];
  const scoreMargin = primary.totalScore - secondary.totalScore;
  const completedCount = results.filter((r) => r.completed).length;
  const totalExercisesCount = 6;

  // Transparent confidence calculation
  const completenessFactor = 0.45 + 0.55 * (completedCount / totalExercisesCount);
  const marginFactor = Math.min(1, 0.45 + scoreMargin / 18);
  const fitFactor = Math.min(1, primary.totalScore / 82);
  const stabilityFactor = Math.min(1, 0.6 + (inTunePct / 100) * 0.4);
  const rawConfidence = 95 * completenessFactor * marginFactor * fitFactor * stabilityFactor;
  const confidencePct = Math.round(Math.max(12, Math.min(96, rawConfidence)));

  const reasons: string[] = [];
  if (completedCount < 4) {
    reasons.push(
      `Solo se completaron ${completedCount} de ${totalExercisesCount} ejercicios guiados.`
    );
  }
  if (scoreMargin < 5.5) {
    reasons.push(
      `Empate cercano entre ${primary.name} (${primary.totalScore.toFixed(1)} pts) y ${secondary.name} (${secondary.totalScore.toFixed(1)} pts).`
    );
  }
  if (primary.totalScore < 52) {
    reasons.push('La coincidencia acústica general es moderada o atípica.');
  }
  if (inTunePct < 45) {
    reasons.push('La estabilidad de afinación fue variable durante la sesión.');
  }

  const isAmbiguous = confidencePct < 60 || scoreMargin < 5.5 || completedCount < 4;
  const ambiguityReason = reasons.length > 0 ? reasons.join(' ') : null;

  const primaryProfile = VOCAL_REGISTERS.find((r) => r.id === primary.registerId)!;
  const recommendations = [...primaryProfile.trainingFocus];
  if (centsStdDev > 24 || inTunePct < 65) {
    recommendations.push(
      'Practica notas sostenidas de 4 segundos en tu zona cómoda observando el afinador para reducir la desviación por debajo de ±20 cents.'
    );
  }
  const comfortRes = results.find((r) => r.exerciseId === 'comfortable_tessitura');
  if (comfortRes?.comfortRating === 'forzada') {
    recommendations.push(
      'Indicaste sensación "Forzada" en la tesitura: descansa la voz, hidrátate y repite los ejercicios en una tonalidad más cómoda.'
    );
  }

  const minHz = midiToHz(userExtMinMidi);
  const maxHz = midiToHz(userExtMaxMidi);
  const tessMinHz = midiToHz(userTessMinMidi);
  const tessMaxHz = midiToHz(userTessMaxMidi);
  const tessCenterHz = midiToHz(userTessCenterMidi);

  const minInfo = frequencyToNoteInfo(minHz);
  const maxInfo = frequencyToNoteInfo(maxHz);
  const tessMinInfo = frequencyToNoteInfo(tessMinHz);
  const tessMaxInfo = frequencyToNoteInfo(tessMaxHz);
  const tessCenterInfo = frequencyToNoteInfo(tessCenterHz);

  const transLoNote = midiToNoteParts(userTransitionMin).noteName;
  const transHiNote = midiToNoteParts(Math.max(userTransitionMin + 1, userTransitionMax)).noteName;

  return {
    timestamp: Date.now(),
    isOrientativeDisclaimer:
      'Estimación acústica orientativa basada en F0, tesitura cómoda y estabilidad. No constituye un diagnóstico clínico ni foniátrico definitivo.',
    primaryCandidate: primary,
    topCandidates: scored.slice(0, 3),
    allScores: scored,
    confidencePct,
    isAmbiguous,
    ambiguityReason,
    completedExercisesCount: completedCount,
    totalExercisesCount,
    totalSamples: allSamples.length,
    extension: {
      minHz,
      maxHz,
      minMidi: Math.round(userExtMinMidi),
      maxMidi: Math.round(userExtMaxMidi),
      minNote: minInfo.noteName,
      maxNote: maxInfo.noteName,
      semitonesSpan: Math.max(0, Math.round(userExtMaxMidi - userExtMinMidi)),
    },
    comfortableTessitura: {
      minHz: tessMinHz,
      maxHz: tessMaxHz,
      centerHz: tessCenterHz,
      minMidi: Math.round(userTessMinMidi),
      maxMidi: Math.round(userTessMaxMidi),
      centerMidi: Math.round(userTessCenterMidi),
      minNote: tessMinInfo.noteName,
      maxNote: tessMaxInfo.noteName,
      centerNote: tessCenterInfo.noteName,
    },
    estimatedTransitionZone: {
      minMidi: userTransitionMin,
      maxMidi: Math.max(userTransitionMin + 1, userTransitionMax),
      label: `${transLoNote}–${transHiNote}`,
    },
    stabilityMetrics: {
      overallCentsStdDev: centsStdDev,
      overallInTunePct: inTunePct,
      meanClarity,
      mostStableNotes,
    },
    recommendations,
  };
}

/** Utility helper for tests: converts Hz directly to continuous MIDI. */
export { hzToMidi };
