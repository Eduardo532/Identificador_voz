import {
  analyzeAudioFrame,
  DEFAULT_MIN_CLARITY,
  DEFAULT_NOISE_GATE_DBFS,
  PitchFrame,
  TemporalMedianFilter,
} from '../dsp/signalAnalysis';

export interface FileAnalysisSummary {
  fileName: string;
  durationSec: number;
  sampleRate: number;
  frames: PitchFrame[];
  voicedFrames: PitchFrame[];
}

/**
 * Decodes a local audio file (.wav, .mp3, .m4a, .ogg) completely client-side
 * with Web Audio API decodeAudioData and runs it through the YIN DSP engine.
 */
export async function analyzeAudioFile(
  file: File,
  noiseGateDbFs = DEFAULT_NOISE_GATE_DBFS,
  minClarity = DEFAULT_MIN_CLARITY
): Promise<FileAnalysisSummary> {
  const arrayBuffer = await file.arrayBuffer();
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();

  try {
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
    const mono = mixToMono(audioBuffer);
    const sampleRate = audioBuffer.sampleRate;
    const frameSize = 4096;
    const hopSize = 1024;
    const medianFilter = new TemporalMedianFilter(5);
    const frames: PitchFrame[] = [];

    for (let offset = 0; offset + frameSize <= mono.length; offset += hopSize) {
      const slice = mono.subarray(offset, offset + frameSize);
      const timestampMs = (offset / sampleRate) * 1000;
      const frame = analyzeAudioFrame(
        slice,
        { sampleRate, noiseGateDbFs, minClarity },
        medianFilter,
        timestampMs
      );
      frames.push(frame);
    }

    return {
      fileName: file.name,
      durationSec: audioBuffer.duration,
      sampleRate,
      frames,
      voicedFrames: frames.filter((f) => f.voiced),
    };
  } finally {
    if (ctx.state !== 'closed') {
      await ctx.close();
    }
  }
}

function mixToMono(buffer: AudioBuffer): Float32Array {
  if (buffer.numberOfChannels === 1) {
    return buffer.getChannelData(0);
  }
  const length = buffer.length;
  const mono = new Float32Array(length);
  const channels = buffer.numberOfChannels;
  for (let ch = 0; ch < channels; ch += 1) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < length; i += 1) {
      mono[i] += data[i] / channels;
    }
  }
  return mono;
}
