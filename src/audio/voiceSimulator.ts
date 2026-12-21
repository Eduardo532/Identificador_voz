import { midiToHz } from '../dsp/musicTheory';
import {
  analyzeAudioFrame,
  DEFAULT_MIN_CLARITY,
  DEFAULT_NOISE_GATE_DBFS,
  PitchFrame,
  TemporalMedianFilter,
} from '../dsp/signalAnalysis';

export type SimulatorVoiceProfile = 'bajo' | 'baritono' | 'tenor' | 'contralto' | 'mezzosoprano' | 'soprano';

export interface SimulatorOptions {
  baseFreqHz: number;
  vibratoDepthCents?: number;
  vibratoRateHz?: number;
  amplitude?: number;
  sampleRate?: number;
}

/**
 * Generates an acoustic vocal-like PCM frame with fundamental, upper harmonics,
 * subtle vibrato, and light breath noise, then analyzes it through the real YIN DSP engine.
 */
export class AcousticVoiceSimulator {
  private phase = 0;
  private sampleCounter = 0;
  private timerId: number | null = null;
  private medianFilter = new TemporalMedianFilter(5);
  private running = false;

  generateFrame(options: SimulatorOptions): Float32Array {
    const {
      baseFreqHz,
      vibratoDepthCents = 12,
      vibratoRateHz = 5.4,
      amplitude = 0.28,
      sampleRate = 48000,
    } = options;
    const frameSize = 4096;
    const buffer = new Float32Array(frameSize);

    for (let i = 0; i < frameSize; i += 1) {
      const t = (this.sampleCounter + i) / sampleRate;
      const vibratoRatio = Math.pow(
        2,
        (vibratoDepthCents * Math.sin(2 * Math.PI * vibratoRateHz * t)) / 1200
      );
      const instFreq = baseFreqHz * vibratoRatio;
      const dPhase = (2 * Math.PI * instFreq) / sampleRate;
      this.phase += dPhase;

      // Rich vocal-like harmonic spectrum (even 2nd harmonic strong enough to challenge naive detectors)
      const signal =
        0.48 * Math.sin(this.phase) +
        0.55 * Math.sin(this.phase * 2) +
        0.3 * Math.sin(this.phase * 3) +
        0.15 * Math.sin(this.phase * 4) +
        0.07 * Math.sin(this.phase * 5);

      const breath = (Math.random() * 2 - 1) * 0.012;
      buffer[i] = amplitude * (signal * 0.55 + breath);
    }

    this.sampleCounter += 1024;
    return buffer;
  }

  startStream(
    getTargetFreqHz: () => number,
    onFrame: (frame: PitchFrame) => void,
    noiseGateDbFs = DEFAULT_NOISE_GATE_DBFS
  ): void {
    this.stop();
    this.running = true;
    this.medianFilter.reset();

    const sampleRate = 48000;
    this.timerId = window.setInterval(() => {
      if (!this.running) return;
      const freq = getTargetFreqHz();
      const buffer = this.generateFrame({ baseFreqHz: freq, sampleRate });
      const frame = analyzeAudioFrame(
        buffer,
        { sampleRate, noiseGateDbFs, minClarity: DEFAULT_MIN_CLARITY },
        this.medianFilter,
        performance.now()
      );
      onFrame(frame);
    }, 45);
  }

  stop(): void {
    this.running = false;
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
    this.medianFilter.reset();
  }

  isRunning(): boolean {
    return this.running;
  }
}

/** Suggests a natural target frequency sweep for a simulated vocal profile per exercise. */
export function getSimulatedSweepNotes(profile: SimulatorVoiceProfile): {
  comfortableMidMidi: number;
  lowMidi: number;
  highMidi: number;
} {
  switch (profile) {
    case 'bajo':
      return { comfortableMidMidi: 48, lowMidi: 40, highMidi: 60 }; // E2 - C4, mid C3
    case 'baritono':
      return { comfortableMidMidi: 52, lowMidi: 44, highMidi: 65 }; // G#2 - F4, mid E3
    case 'tenor':
      return { comfortableMidMidi: 58, lowMidi: 48, highMidi: 70 }; // C3 - A#4, mid A#3
    case 'contralto':
      return { comfortableMidMidi: 62, lowMidi: 53, highMidi: 74 }; // F3 - D5, mid D4
    case 'mezzosoprano':
      return { comfortableMidMidi: 65, lowMidi: 57, highMidi: 79 }; // A3 - G5, mid F4
    case 'soprano':
      return { comfortableMidMidi: 71, lowMidi: 60, highMidi: 84 }; // C4 - C6, mid B4
  }
}

export function getSimulatedSweepHz(
  profile: SimulatorVoiceProfile,
  progress01: number,
  mode: 'ascending' | 'descending' | 'sustained' | 'extension' | 'tessitura' | 'vowels'
): number {
  const { comfortableMidMidi, lowMidi, highMidi } = getSimulatedSweepNotes(profile);
  const p = Math.max(0, Math.min(1, progress01));
  switch (mode) {
    case 'ascending':
      return midiToHz(comfortableMidMidi - 3 + p * 10);
    case 'descending':
      return midiToHz(comfortableMidMidi + 4 - p * 10);
    case 'sustained':
      return midiToHz(comfortableMidMidi);
    case 'extension':
      return p < 0.5 ? midiToHz(comfortableMidMidi - p * 2 * (comfortableMidMidi - lowMidi)) : midiToHz(comfortableMidMidi + (p - 0.5) * 2 * (highMidi - comfortableMidMidi));
    case 'tessitura':
      return midiToHz(comfortableMidMidi + Math.sin(p * Math.PI * 2) * 3);
    case 'vowels':
      return midiToHz(comfortableMidMidi + Math.floor(p * 5) * 0.5);
  }
}
