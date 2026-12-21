import { midiToHz } from '../dsp/musicTheory';

export interface PlayNoteOptions {
  durationSec?: number;
  volume?: number;
  delaySec?: number;
}

/**
 * Web Audio API synthesizer for vocal guide tones, reference scales,
 * and interactive piano key playback. Uses warm soft harmonics, a low-pass
 * filter, and an ADSR envelope to prevent clicks.
 */
export class ReferenceSynthesizer {
  private ctx: AudioContext | null = null;
  private activeNodes: Set<{ stop: () => void }> = new Set();
  private scheduledTimers: number[] = [];

  private ensureContext(): AudioContext {
    if (!this.ctx || this.ctx.state === 'closed') {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  /** Plays a single note at the given frequency in Hz. */
  playFrequency(frequencyHz: number, options: PlayNoteOptions = {}): void {
    const { durationSec = 0.75, volume = 0.22, delaySec = 0 } = options;
    const ctx = this.ensureContext();
    const startTime = ctx.currentTime + delaySec;

    const masterGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(frequencyHz * 4.5, 4200), startTime);
    filter.Q.setValueAtTime(0.7, startTime);

    const oscFundamental = ctx.createOscillator();
    oscFundamental.type = 'triangle';
    oscFundamental.frequency.setValueAtTime(frequencyHz, startTime);

    const oscWarm = ctx.createOscillator();
    oscWarm.type = 'sine';
    oscWarm.frequency.setValueAtTime(frequencyHz * 2, startTime);

    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.18, startTime);

    // Smooth ADSR envelope
    const attack = 0.03;
    const decay = 0.12;
    const sustainLevel = volume * 0.7;
    const release = 0.16;
    const sustainEnd = Math.max(startTime + attack + decay, startTime + durationSec - release);
    const stopTime = sustainEnd + release;

    masterGain.gain.setValueAtTime(0.0001, startTime);
    masterGain.gain.linearRampToValueAtTime(volume, startTime + attack);
    masterGain.gain.linearRampToValueAtTime(sustainLevel, startTime + attack + decay);
    masterGain.gain.setValueAtTime(sustainLevel, sustainEnd);
    masterGain.gain.exponentialRampToValueAtTime(0.0001, stopTime);

    oscFundamental.connect(filter);
    oscWarm.connect(subGain);
    subGain.connect(filter);
    filter.connect(masterGain);
    masterGain.connect(ctx.destination);

    oscFundamental.start(startTime);
    oscWarm.start(startTime);
    oscFundamental.stop(stopTime + 0.02);
    oscWarm.stop(stopTime + 0.02);

    const handle = {
      stop: () => {
        try {
          const now = ctx.currentTime;
          masterGain.gain.cancelScheduledValues(now);
          masterGain.gain.setValueAtTime(Math.max(masterGain.gain.value, 0.0001), now);
          masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.04);
          oscFundamental.stop(now + 0.05);
          oscWarm.stop(now + 0.05);
        } catch {
          // Ignore already stopped oscillators
        }
      },
    };
    this.activeNodes.add(handle);
    oscFundamental.onended = () => {
      this.activeNodes.delete(handle);
    };
  }

  /** Plays a MIDI note number. */
  playMidi(midi: number, options: PlayNoteOptions = {}): void {
    this.playFrequency(midiToHz(midi), options);
  }

  /** Plays a sequence of MIDI notes (e.g. guide scale or arpeggio). */
  playSequence(
    midiNotes: number[],
    stepDurationSec = 0.45,
    onNoteStart?: (midi: number, index: number) => void
  ): void {
    this.stopAll();
    midiNotes.forEach((midi, idx) => {
      const delaySec = idx * stepDurationSec;
      this.playMidi(midi, {
        durationSec: stepDurationSec * 0.92,
        delaySec,
        volume: 0.2,
      });
      if (onNoteStart) {
        const timerId = window.setTimeout(() => {
          onNoteStart(midi, idx);
        }, delaySec * 1000);
        this.scheduledTimers.push(timerId);
      }
    });
  }

  /** Immediately stops all active and scheduled reference tones. */
  stopAll(): void {
    for (const timerId of this.scheduledTimers) {
      window.clearTimeout(timerId);
    }
    this.scheduledTimers = [];
    for (const node of this.activeNodes) {
      node.stop();
    }
    this.activeNodes.clear();
  }
}
