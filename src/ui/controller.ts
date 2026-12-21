import { SimulatorVoiceProfile } from '../audio/voiceSimulator';
import { ComfortRating, ExerciseId, VowelSymbol } from '../exercises/exerciseDefinitions';
import { SavedAssessment } from '../storage/historyStore';
import { SectionId } from './state';

export interface AppController {
  navigate: (section: SectionId) => void;
  startMic: () => Promise<boolean>;
  stopAllInputs: () => void;
  runNoiseCalibration: () => Promise<void>;
  setNoiseGateDbFs: (dbFs: number) => void;
  setBaseReferenceMidi: (midi: number) => void;
  playReferenceNote: (midi: number) => void;
  playExerciseReference: (exerciseId: ExerciseId) => void;
  startSimulatorStream: (
    profile: SimulatorVoiceProfile,
    mode?: 'tuner' | 'exercise',
    exerciseId?: ExerciseId
  ) => void;
  selectExercise: (id: ExerciseId) => void;
  startExerciseRecording: (useSimulator?: boolean) => Promise<void>;
  stopExerciseRecording: () => void;
  setActiveVowel: (vowel: VowelSymbol) => void;
  setComfortRating: (rating: ComfortRating) => void;
  analyzeUploadedFile: (file: File) => Promise<void>;
  computeAndShowResults: () => void;
  resetAllSession: () => void;
  getActiveRecorderStats: () => {
    sampleCount: number;
    sustainedSeconds: number;
    vowelCounts: Record<VowelSymbol, number>;
  } | null;
  reloadSavedAssessment: (entry: SavedAssessment) => void;
  deleteSavedAssessment: (id: string) => void;
  exportCurrentReport: () => void;
}
