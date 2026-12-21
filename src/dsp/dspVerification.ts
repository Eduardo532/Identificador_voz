import { frequencyToNoteInfo, midiToHz } from './musicTheory';
import { analyzeAudioFrame } from './signalAnalysis';
import { detectPitchYin } from './yin';

export interface DspCheckResult {
  name: string;
  passed: boolean;
  detail: string;
}

/** Generates a synthetic PCM signal for verification without external fixtures. */
export function generateSyntheticBuffer(
  sampleRate: number,
  length: number,
  harmonics: Array<{ freqHz: number; amp: number }>,
  noiseAmp = 0
): Float32Array {
  const buf = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    let val = 0;
    const t = i / sampleRate;
    for (const h of harmonics) {
      val += h.amp * Math.sin(2 * Math.PI * h.freqHz * t);
    }
    if (noiseAmp > 0) {
      val += noiseAmp * (Math.random() * 2 - 1);
    }
    buf[i] = val;
  }
  return buf;
}

/** Runs an in-browser self-test of YIN, harmonic immunity, noise gate, and note theory. */
export function runDspSelfVerification(sampleRate = 48000): DspCheckResult[] {
  const results: DspCheckResult[] = [];
  const frameSize = 4096;

  // 1. Sweep pure tones E2 (82.41 Hz) to C6 (1046.50 Hz)
  const testNotes = [
    { label: 'E2', hz: 82.41 },
    { label: 'A2', hz: 110.0 },
    { label: 'C3', hz: 130.81 },
    { label: 'G3', hz: 196.0 },
    { label: 'C4', hz: 261.63 },
    { label: 'A4', hz: 440.0 },
    { label: 'E5', hz: 659.25 },
    { label: 'C6', hz: 1046.5 },
  ];
  let maxErr = 0;
  let worstNote = 'E2';
  for (const n of testNotes) {
    const buf = generateSyntheticBuffer(sampleRate, frameSize, [{ freqHz: n.hz, amp: 0.6 }]);
    const res = detectPitchYin(buf, { sampleRate });
    const err = res.frequencyHz === null ? Infinity : Math.abs(res.frequencyHz - n.hz);
    if (err > maxErr) {
      maxErr = err;
      worstNote = n.label;
    }
  }
  results.push({
    name: 'Barrido tonos puros (E2–C6)',
    passed: maxErr < 1.5,
    detail: `Error máximo: ${maxErr.toFixed(3)} Hz en ${worstNote} (límite < 1.5 Hz)`,
  });

  // 2. Strong 2nd and 3rd harmonics immunity
  const f0 = 146.83; // D3
  const harmonicBuf = generateSyntheticBuffer(sampleRate, frameSize, [
    { freqHz: f0, amp: 0.2 },
    { freqHz: f0 * 2, amp: 0.55 },
    { freqHz: f0 * 3, amp: 0.45 },
  ]);
  const harmonicRes = detectPitchYin(harmonicBuf, { sampleRate });
  const harmonicErr =
    harmonicRes.frequencyHz === null ? Infinity : Math.abs(harmonicRes.frequencyHz - f0);
  results.push({
    name: 'Inmunidad a 2.º y 3.º armónico dominantes',
    passed: harmonicErr < 1.5,
    detail:
      harmonicRes.frequencyHz !== null
        ? `F0 esperado ${f0} Hz -> detectado ${harmonicRes.frequencyHz.toFixed(2)} Hz`
        : 'No detectado',
  });

  // 3. Silence & low noise rejection
  const silenceBuf = new Float32Array(frameSize);
  const quietNoiseBuf = generateSyntheticBuffer(sampleRate, frameSize, [], 0.001);
  const silenceFrame = analyzeAudioFrame(silenceBuf, { sampleRate, noiseGateDbFs: -50 });
  const noiseFrame = analyzeAudioFrame(quietNoiseBuf, { sampleRate, noiseGateDbFs: -50 });
  results.push({
    name: 'Rechazo de silencio y ruido bajo umbral',
    passed: !silenceFrame.voiced && !noiseFrame.voiced,
    detail: `Silencio: ${silenceFrame.dbfs.toFixed(1)} dBFS, Ruido: ${noiseFrame.dbfs.toFixed(1)} dBFS`,
  });

  // 4. White noise above gate rejection (non-tonal)
  const loudNoiseBuf = generateSyntheticBuffer(sampleRate, frameSize, [], 0.2);
  const loudNoiseFrame = analyzeAudioFrame(loudNoiseBuf, { sampleRate, noiseGateDbFs: -50 });
  results.push({
    name: 'Rechazo de ruido blanco no tonal',
    passed: !loudNoiseFrame.voiced,
    detail: `Claridad detectada: ${(loudNoiseFrame.clarity * 100).toFixed(1)}% (requerido >= 85%)`,
  });

  // 5. Music theory consistency
  const a4 = frequencyToNoteInfo(440);
  const c4Hz = midiToHz(60);
  const theoryOk =
    a4.noteName === 'A4' &&
    a4.latinName === 'La4' &&
    a4.cents === 0 &&
    Math.abs(c4Hz - 261.6256) < 0.01;
  results.push({
    name: 'Conversión Hz ↔ MIDI ↔ Nota/Cents',
    passed: theoryOk,
    detail: `440 Hz -> ${a4.noteName} (${a4.latinName}), ${a4.cents} cents; MIDI 60 -> ${c4Hz.toFixed(2)} Hz`,
  });

  return results;
}
