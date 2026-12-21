import { describe, expect, it } from 'vitest';
import {
  frequencyToNoteInfo,
  getPianoRangeKeys,
  hzToMidi,
  midiToHz,
  noteNameToMidi,
} from '../src/dsp/musicTheory';
import { analyzeAudioFrame, TemporalMedianFilter } from '../src/dsp/signalAnalysis';
import { detectPitchYin } from '../src/dsp/yin';

function createTone(
  sampleRate: number,
  length: number,
  partials: Array<{ freqHz: number; amp: number }>,
  noiseAmp = 0
): Float32Array {
  const buf = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    const t = i / sampleRate;
    let sum = 0;
    for (const p of partials) {
      sum += p.amp * Math.sin(2 * Math.PI * p.freqHz * t);
    }
    if (noiseAmp > 0) {
      // Deterministic pseudo-noise using sin hash for reproducible tests
      const pseudo = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
      const frac = (pseudo - Math.floor(pseudo)) * 2 - 1;
      sum += noiseAmp * frac;
    }
    buf[i] = sum;
  }
  return buf;
}

describe('musicTheory', () => {
  it('converts Hz <-> MIDI <-> Note/Cents accurately', () => {
    expect(hzToMidi(440)).toBeCloseTo(69, 6);
    expect(midiToHz(69)).toBeCloseTo(440, 6);
    expect(midiToHz(60)).toBeCloseTo(261.6256, 3);

    const e2 = frequencyToNoteInfo(82.4069);
    expect(e2.noteName).toBe('E2');
    expect(e2.latinName).toBe('Mi2');
    expect(e2.octave).toBe(2);
    expect(e2.cents).toBe(0);

    const c6 = frequencyToNoteInfo(1046.502);
    expect(c6.noteName).toBe('C6');
    expect(c6.latinName).toBe('Do6');
    expect(c6.cents).toBe(0);

    // +25 cents sharp from A4
    const sharpA4 = 440 * Math.pow(2, 25 / 1200);
    const infoSharp = frequencyToNoteInfo(sharpA4);
    expect(infoSharp.noteName).toBe('A4');
    expect(infoSharp.cents).toBe(25);

    // -20 cents flat from C4
    const flatC4 = 261.6256 * Math.pow(2, -20 / 1200);
    const infoFlat = frequencyToNoteInfo(flatC4);
    expect(infoFlat.noteName).toBe('C4');
    expect(infoFlat.cents).toBe(-20);

    expect(noteNameToMidi('C2')).toBe(36);
    expect(noteNameToMidi('C6')).toBe(84);
    expect(getPianoRangeKeys().length).toBe(49);
  });
});

describe('YIN pitch detector', () => {
  const sampleRate = 48000;
  const frameSize = 4096;

  it('detects pure tones from E2 (82.41 Hz) to C6 (1046.50 Hz) with < 1.5 Hz error', () => {
    const notes = [
      82.41, // E2
      98.0, // G2
      110.0, // A2
      130.81, // C3
      164.81, // E3
      196.0, // G3
      220.0, // A3
      261.63, // C4
      329.63, // E4
      440.0, // A4
      523.25, // C5
      659.25, // E5
      880.0, // A5
      1046.5, // C6
    ];

    for (const freq of notes) {
      const buf = createTone(sampleRate, frameSize, [{ freqHz: freq, amp: 0.7 }]);
      const res = detectPitchYin(buf, { sampleRate });
      expect(res.frequencyHz).not.toBeNull();
      expect(Math.abs((res.frequencyHz as number) - freq)).toBeLessThan(1.5);
      expect(res.clarity).toBeGreaterThan(0.95);
    }
  });

  it('remains immune to dominant 2nd and 3rd harmonics without octave jumps', () => {
    const fundamentals = [98.0, 146.83, 220.0, 329.63];
    for (const f0 of fundamentals) {
      // 2nd and 3rd harmonics have higher amplitude than F0
      const buf = createTone(sampleRate, frameSize, [
        { freqHz: f0, amp: 0.2 },
        { freqHz: f0 * 2, amp: 0.55 },
        { freqHz: f0 * 3, amp: 0.45 },
      ]);
      const res = detectPitchYin(buf, { sampleRate });
      expect(res.frequencyHz).not.toBeNull();
      expect(Math.abs((res.frequencyHz as number) - f0)).toBeLessThan(1.5);
    }
  });

  it('rejects silence and noise below threshold as well as non-tonal white noise', () => {
    const silence = new Float32Array(frameSize);
    const resSilence = analyzeAudioFrame(silence, { sampleRate, noiseGateDbFs: -50 });
    expect(resSilence.voiced).toBe(false);
    expect(resSilence.frequencyHz).toBeNull();
    expect(resSilence.rejectionReason).toBe('silence');

    const quietNoise = createTone(sampleRate, frameSize, [], 0.001);
    const resQuiet = analyzeAudioFrame(quietNoise, { sampleRate, noiseGateDbFs: -50 });
    expect(resQuiet.voiced).toBe(false);
    expect(resQuiet.frequencyHz).toBeNull();

    const loudWhiteNoise = createTone(sampleRate, frameSize, [], 0.25);
    const resNoise = analyzeAudioFrame(loudWhiteNoise, { sampleRate, noiseGateDbFs: -50 });
    expect(resNoise.voiced).toBe(false);
    expect(resNoise.frequencyHz).toBeNull();
  });

  it('smooths single-frame outlier spikes via 5-frame temporal median filter', () => {
    const filter = new TemporalMedianFilter(5);
    expect(filter.push(220)).toBe(220);
    expect(filter.push(221)).toBe(220.5);
    expect(filter.push(440)).toBe(221); // Single octave spike rejected by median
    expect(filter.push(219)).toBe(220.5);
    expect(filter.push(220)).toBe(220);
  });
});
