import { MicErrorInfo, MicStatus } from '../audio/audioEngine';
import { CalibrationResult } from '../audio/noiseCalibrator';
import { SimulatorVoiceProfile } from '../audio/voiceSimulator';
import { VoiceClassificationReport } from '../classifier/voiceClassifier';
import { DEFAULT_NOISE_GATE_DBFS, PitchFrame } from '../dsp/signalAnalysis';
import { EXERCISE_DEFINITIONS, ExerciseId } from '../exercises/exerciseDefinitions';
import { ExerciseResult } from '../exercises/exerciseRunner';
import { CompactContourPoint, loadHistory, SavedAssessment } from '../storage/historyStore';

export type SectionId =
  | 'inicio'
  | 'preparacion'
  | 'evaluacion'
  | 'analisis'
  | 'resultados'
  | 'historial';

export type InputSourceMode = 'none' | 'mic' | 'simulator' | 'file';

export interface AppState {
  activeSection: SectionId;
  micStatus: MicStatus;
  micError: MicErrorInfo | null;
  activeInputSource: InputSourceMode;
  noiseGateDbFs: number;
  calibrationResult: CalibrationResult | null;
  isCalibrating: boolean;
  calibrationProgress01: number;
  baseReferenceMidi: number; // Optional guide note (does NOT bias classification)
  latestFrame: PitchFrame | null;
  tunerHistory: Array<{ timestampMs: number; frequencyHz: number | null; cents: number }>;
  activeExerciseId: ExerciseId;
  isRecordingExercise: boolean;
  exerciseResults: Record<ExerciseId, ExerciseResult>;
  report: VoiceClassificationReport | null;
  reloadedContour: CompactContourPoint[] | null;
  simulatorProfile: SimulatorVoiceProfile;
  history: SavedAssessment[];
}

function createEmptyResults(): Record<ExerciseId, ExerciseResult> {
  const out = {} as Record<ExerciseId, ExerciseResult>;
  for (const def of EXERCISE_DEFINITIONS) {
    out[def.id] = {
      exerciseId: def.id,
      completed: false,
      failedAttemptReason: null,
      samples: [],
      metrics: {
        sampleCount: 0,
        totalFrames: 0,
        noisyRejectedCount: 0,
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
      },
      updatedAt: 0,
    };
  }
  return out;
}

export class AppStore {
  private state: AppState;
  private listeners = new Set<() => void>();
  private frameListeners = new Set<(frame: PitchFrame) => void>();

  constructor() {
    this.state = {
      activeSection: 'inicio',
      micStatus: 'idle',
      micError: null,
      activeInputSource: 'none',
      noiseGateDbFs: DEFAULT_NOISE_GATE_DBFS,
      calibrationResult: null,
      isCalibrating: false,
      calibrationProgress01: 0,
      baseReferenceMidi: 60, // C4 default guide pitch
      latestFrame: null,
      tunerHistory: [],
      activeExerciseId: 'ascending_scale',
      isRecordingExercise: false,
      exerciseResults: createEmptyResults(),
      report: null,
      reloadedContour: null,
      simulatorProfile: 'tenor',
      history: loadHistory(),
    };
  }

  getState(): AppState {
    return this.state;
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  subscribeFrames(fn: (frame: PitchFrame) => void): () => void {
    this.frameListeners.add(fn);
    return () => this.frameListeners.delete(fn);
  }

  setState(partial: Partial<AppState>): void {
    this.state = { ...this.state, ...partial };
    for (const fn of this.listeners) {
      fn();
    }
  }

  pushLiveFrame(frame: PitchFrame): void {
    const nextHistory = [
      ...this.state.tunerHistory.slice(-119),
      {
        timestampMs: frame.timestampMs,
        frequencyHz: frame.voiced ? frame.frequencyHz : null,
        cents: frame.note?.cents ?? 0,
      },
    ];
    this.state = {
      ...this.state,
      latestFrame: frame,
      tunerHistory: nextHistory,
    };
    for (const fn of this.frameListeners) {
      fn(frame);
    }
  }

  resetSession(): void {
    this.setState({
      activeExerciseId: 'ascending_scale',
      isRecordingExercise: false,
      exerciseResults: createEmptyResults(),
      report: null,
      reloadedContour: null,
    });
  }
}
