import './styles/main.css';
import { MicrophoneAudioEngine } from './audio/audioEngine';
import { analyzeAudioFile } from './audio/fileAnalyzer';
import { computeNoiseGateFromSamples } from './audio/noiseCalibrator';
import { ReferenceSynthesizer } from './audio/synthesizer';
import {
  AcousticVoiceSimulator,
  getSimulatedSweepHz,
  SimulatorVoiceProfile,
} from './audio/voiceSimulator';
import { classifyVoiceSession } from './classifier/voiceClassifier';
import { PitchFrame } from './dsp/signalAnalysis';
import {
  ComfortRating,
  EXERCISE_DEFINITIONS,
  ExerciseId,
  getExerciseById,
  VOWEL_LIST,
  VowelSymbol,
} from './exercises/exerciseDefinitions';
import { ActiveExerciseRecorder } from './exercises/exerciseRunner';
import {
  deleteAssessmentFromHistory,
  exportReportAsJson,
  loadHistory,
  SavedAssessment,
  saveAssessmentToHistory,
} from './storage/historyStore';
import { renderMicBanner } from './ui/components/micBanner';
import { AppController } from './ui/controller';
import { mountAnalysisSection } from './ui/sections/analysisSection';
import { mountEvalSection } from './ui/sections/evalSection';
import { mountHistorySection } from './ui/sections/historySection';
import { mountHomeSection } from './ui/sections/homeSection';
import { mountPrepSection } from './ui/sections/prepSection';
import { mountResultsSection } from './ui/sections/resultsSection';
import { AppStore, SectionId } from './ui/state';

const NAV_ITEMS: Array<{ id: SectionId; label: string }> = [
  { id: 'inicio', label: '1. Inicio' },
  { id: 'preparacion', label: '2. Preparación' },
  { id: 'evaluacion', label: '3. Evaluación vocal' },
  { id: 'analisis', label: '4. Análisis' },
  { id: 'resultados', label: '5. Resultados' },
  { id: 'historial', label: '6. Historial' },
];

function bootstrap(): void {
  const root = document.querySelector<HTMLElement>('#app');
  if (!root) return;

  root.innerHTML = `
    <div class="app-shell">
      <header class="topbar">
        <div class="brand">
          <span class="brand-mark">V</span>
          <span>Identificador de Voz</span>
        </div>
        <nav class="nav-tabs" id="main-nav" aria-label="Navegación principal">
          ${NAV_ITEMS.map(
            (n) => `<button type="button" class="nav-tab" data-nav="${n.id}">${n.label}</button>`
          ).join('')}
        </nav>
      </header>
      <div id="global-mic-banner" class="global-mic-banner hidden"></div>
      <main id="section-mount"></main>
    </div>
  `;

  const store = new AppStore();
  const synth = new ReferenceSynthesizer();
  const simulator = new AcousticVoiceSimulator();
  let activeRecorder: ActiveExerciseRecorder | null = null;
  let calibrationSamples: number[] | null = null;

  const handleIncomingFrame = (frame: PitchFrame) => {
    store.pushLiveFrame(frame);
    if (calibrationSamples !== null) {
      calibrationSamples.push(frame.dbfs);
    }
    if (activeRecorder && store.getState().isRecordingExercise) {
      activeRecorder.ingestFrame(frame);
    }
  };

  const micEngine = new MicrophoneAudioEngine({
    onFrame: handleIncomingFrame,
    onStatusChange: (status, error) => {
      store.setState({
        micStatus: status,
        micError: error ?? null,
        activeInputSource:
          status === 'listening'
            ? 'mic'
            : store.getState().activeInputSource === 'mic'
              ? 'none'
              : store.getState().activeInputSource,
      });
    },
  });

  const finalizeActiveRecording = () => {
    if (!activeRecorder) return;
    const prev = store.getState().exerciseResults[activeRecorder.exerciseId];
    const finalized = activeRecorder.finalize(prev.comfortRating);
    const nextResults = {
      ...store.getState().exerciseResults,
      [activeRecorder.exerciseId]: finalized,
    };
    activeRecorder = null;
    store.setState({
      isRecordingExercise: false,
      exerciseResults: nextResults,
    });
  };

  const controller: AppController = {
    navigate(section: SectionId) {
      synth.stopAll();
      if (store.getState().isRecordingExercise) {
        controller.stopExerciseRecording();
      }
      store.setState({ activeSection: section });
    },

    async startMic() {
      simulator.stop();
      return micEngine.start();
    },

    stopAllInputs() {
      if (store.getState().isRecordingExercise) {
        finalizeActiveRecording();
      }
      simulator.stop();
      micEngine.stop();
      synth.stopAll();
      store.setState({ activeInputSource: 'none', micStatus: 'idle' });
    },

    async runNoiseCalibration() {
      const started = await controller.startMic();
      if (!started) return;

      calibrationSamples = [];
      store.setState({ isCalibrating: true, calibrationProgress01: 0 });

      const durationMs = 2000;
      const startTs = performance.now();
      const timer = window.setInterval(() => {
        const elapsed = performance.now() - startTs;
        const p = Math.min(1, elapsed / durationMs);
        store.setState({ calibrationProgress01: p });
        if (elapsed >= durationMs) {
          window.clearInterval(timer);
          const samples = calibrationSamples ?? [];
          calibrationSamples = null;
          const result = computeNoiseGateFromSamples(samples);
          micEngine.setNoiseGateDbFs(result.recommendedGateDbFs);
          store.setState({
            isCalibrating: false,
            calibrationProgress01: 1,
            calibrationResult: result,
            noiseGateDbFs: result.recommendedGateDbFs,
          });
        }
      }, 100);
    },

    setNoiseGateDbFs(dbFs: number) {
      micEngine.setNoiseGateDbFs(dbFs);
      store.setState({ noiseGateDbFs: dbFs });
    },

    setBaseReferenceMidi(midi: number) {
      store.setState({ baseReferenceMidi: midi });
    },

    playReferenceNote(midi: number) {
      synth.playMidi(midi, { durationSec: 0.9, volume: 0.24 });
    },

    playExerciseReference(exerciseId: ExerciseId) {
      const def = getExerciseById(exerciseId);
      const base = store.getState().baseReferenceMidi;
      const notes = def.referenceOffsets.map((offset) => base + offset);
      synth.playSequence(notes, def.referenceStepSec);
    },

    startSimulatorStream(
      profile: SimulatorVoiceProfile,
      mode: 'tuner' | 'exercise' = 'tuner',
      exerciseId?: ExerciseId
    ) {
      micEngine.stop();
      store.setState({ activeInputSource: 'simulator', simulatorProfile: profile });
      const startMs = performance.now();
      const exModeMap: Record<ExerciseId, 'ascending' | 'descending' | 'sustained' | 'extension' | 'tessitura' | 'vowels'> = {
        ascending_scale: 'ascending',
        descending_scale: 'descending',
        sustained_note: 'sustained',
        vocal_extension: 'extension',
        comfortable_tessitura: 'tessitura',
        vowel_test: 'vowels',
      };

      simulator.startStream(
        () => {
          const elapsedSec = (performance.now() - startMs) / 1000;
          const p = (elapsedSec % 6) / 6;
          if (mode === 'exercise' && exerciseId) {
            if (exerciseId === 'vowel_test' && activeRecorder) {
              const vowelIdx = Math.min(4, Math.floor(p * 5));
              activeRecorder.setVowel(VOWEL_LIST[vowelIdx]);
            }
            return getSimulatedSweepHz(profile, p, exModeMap[exerciseId]);
          }
          return getSimulatedSweepHz(profile, p, 'tessitura');
        },
        handleIncomingFrame,
        store.getState().noiseGateDbFs
      );
    },

    selectExercise(id: ExerciseId) {
      if (store.getState().isRecordingExercise) {
        controller.stopExerciseRecording();
      }
      store.setState({ activeExerciseId: id });
    },

    async startExerciseRecording(useSimulator = false) {
      const exId = store.getState().activeExerciseId;
      activeRecorder = new ActiveExerciseRecorder(exId);

      if (useSimulator) {
        store.setState({ isRecordingExercise: true });
        controller.startSimulatorStream(store.getState().simulatorProfile, 'exercise', exId);
        return;
      }

      const ok = await controller.startMic();
      if (!ok) {
        activeRecorder = null;
        return;
      }
      store.setState({ isRecordingExercise: true });
    },

    stopExerciseRecording() {
      finalizeActiveRecording();
      if (store.getState().activeInputSource === 'simulator') {
        simulator.stop();
        store.setState({ activeInputSource: 'none' });
      }
    },

    setActiveVowel(vowel: VowelSymbol) {
      activeRecorder?.setVowel(vowel);
    },

    setComfortRating(rating: ComfortRating) {
      const exId = store.getState().activeExerciseId;
      const current = store.getState().exerciseResults[exId];
      store.setState({
        exerciseResults: {
          ...store.getState().exerciseResults,
          [exId]: { ...current, comfortRating: rating },
        },
      });
    },

    async analyzeUploadedFile(file: File) {
      const exId = store.getState().activeExerciseId;
      const summary = await analyzeAudioFile(file, store.getState().noiseGateDbFs);
      const recorder = new ActiveExerciseRecorder(exId);
      summary.frames.forEach((f, idx) => {
        if (exId === 'vowel_test') {
          const vowelIdx = Math.min(4, Math.floor((idx / Math.max(1, summary.frames.length)) * 5));
          recorder.setVowel(VOWEL_LIST[vowelIdx]);
        }
        recorder.ingestFrame(f);
      });
      const prev = store.getState().exerciseResults[exId];
      const result = recorder.finalize(prev.comfortRating);
      store.setState({
        activeInputSource: 'file',
        exerciseResults: {
          ...store.getState().exerciseResults,
          [exId]: result,
        },
      });
    },

    computeAndShowResults() {
      if (store.getState().isRecordingExercise) {
        finalizeActiveRecording();
      }
      const results = EXERCISE_DEFINITIONS.map((d) => store.getState().exerciseResults[d.id]);
      const report = classifyVoiceSession(results);
      saveAssessmentToHistory(report, results);
      store.setState({
        report,
        reloadedContour: null,
        history: loadHistory(),
        activeSection: 'resultados',
      });
    },

    resetAllSession() {
      controller.stopAllInputs();
      store.resetSession();
    },

    getActiveRecorderStats() {
      if (!activeRecorder) return null;
      const samples = activeRecorder.getSamples();
      const vowelCounts: Record<VowelSymbol, number> = { A: 0, E: 0, I: 0, O: 0, U: 0 };
      for (const s of samples) {
        if (s.vowel) vowelCounts[s.vowel] += 1;
      }
      return {
        sampleCount: activeRecorder.getSampleCount(),
        sustainedSeconds: activeRecorder.getSustainedSeconds(),
        vowelCounts,
      };
    },

    reloadSavedAssessment(entry: SavedAssessment) {
      const rebuilt = { ...store.getState().exerciseResults };
      for (const item of entry.exercises) {
        rebuilt[item.exerciseId] = {
          exerciseId: item.exerciseId,
          completed: item.completed,
          failedAttemptReason: null,
          comfortRating: item.comfortRating,
          samples: [],
          metrics: item.metrics,
          updatedAt: entry.createdAt,
        };
      }
      store.setState({
        report: entry.report,
        exerciseResults: rebuilt,
        reloadedContour: entry.contour,
        activeSection: 'resultados',
      });
    },

    deleteSavedAssessment(id: string) {
      const next = deleteAssessmentFromHistory(id);
      store.setState({ history: next });
    },

    exportCurrentReport() {
      const state = store.getState();
      if (!state.report) return;
      const results = EXERCISE_DEFINITIONS.map((d) => state.exerciseResults[d.id]);
      exportReportAsJson(state.report, results);
    },
  };

  // Mount global mic banner
  const bannerEl = document.querySelector<HTMLElement>('#global-mic-banner');
  if (bannerEl) {
    renderMicBanner(bannerEl, store, () => controller.stopAllInputs());
  }

  // Navigation & Section mounting
  const navButtons = root.querySelectorAll<HTMLElement>('[data-nav]');
  const sectionMount = document.querySelector<HTMLElement>('#section-mount')!;
  let currentSection: SectionId | null = null;
  let unmountCurrent: (() => void) | null = null;

  const syncSection = () => {
    const nextSection = store.getState().activeSection;
    navButtons.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.nav === nextSection);
    });

    if (nextSection === currentSection) return;
    currentSection = nextSection;
    if (unmountCurrent) {
      unmountCurrent();
      unmountCurrent = null;
    }

    switch (nextSection) {
      case 'inicio':
        unmountCurrent = mountHomeSection(sectionMount, store, controller);
        break;
      case 'preparacion':
        unmountCurrent = mountPrepSection(sectionMount, store, controller);
        break;
      case 'evaluacion':
        unmountCurrent = mountEvalSection(sectionMount, store, controller);
        break;
      case 'analisis':
        unmountCurrent = mountAnalysisSection(sectionMount, store, controller);
        break;
      case 'resultados':
        unmountCurrent = mountResultsSection(sectionMount, store, controller, synth);
        break;
      case 'historial':
        unmountCurrent = mountHistorySection(sectionMount, store, controller);
        break;
    }
  };

  navButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.nav as SectionId;
      controller.navigate(target);
    });
  });

  syncSection();
  store.subscribe(syncSection);
}

bootstrap();
