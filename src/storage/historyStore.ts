import { VoiceClassificationReport } from '../classifier/voiceClassifier';
import { ComfortRating, ExerciseId } from '../exercises/exerciseDefinitions';
import { ExerciseMetrics, ExerciseResult } from '../exercises/exerciseRunner';

export interface CompactContourPoint {
  tSec: number;
  hz: number;
  midi: number;
  cents: number;
}

export interface CompactExerciseSummary {
  exerciseId: ExerciseId;
  completed: boolean;
  comfortRating?: ComfortRating;
  metrics: ExerciseMetrics;
}

export interface SavedAssessment {
  id: string;
  createdAt: number;
  label: string;
  report: VoiceClassificationReport;
  exercises: CompactExerciseSummary[];
  contour: CompactContourPoint[];
}

const STORAGE_KEY = 'identificador_voz_history_v1';

function downsampleContour(results: ExerciseResult[], maxPoints = 220): CompactContourPoint[] {
  const all = results.flatMap((r) => r.samples);
  if (all.length === 0) return [];
  const t0 = all[0].timestampMs;
  const step = Math.max(1, Math.floor(all.length / maxPoints));
  const out: CompactContourPoint[] = [];
  for (let i = 0; i < all.length; i += step) {
    const s = all[i];
    out.push({
      tSec: Math.max(0, (s.timestampMs - t0) / 1000),
      hz: s.frequencyHz,
      midi: s.midi,
      cents: s.cents,
    });
  }
  return out;
}

export function loadHistory(): SavedAssessment[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SavedAssessment[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveAssessmentToHistory(
  report: VoiceClassificationReport,
  results: ExerciseResult[],
  label?: string
): SavedAssessment {
  const entry: SavedAssessment = {
    id: `eval-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: Date.now(),
    label:
      label ??
      `${report.primaryCandidate.name} (${report.confidencePct}%) · ${new Date().toLocaleDateString('es-ES')}`,
    report,
    exercises: results.map((r) => ({
      exerciseId: r.exerciseId,
      completed: r.completed,
      comfortRating: r.comfortRating,
      metrics: r.metrics,
    })),
    contour: downsampleContour(results),
  };

  const list = loadHistory();
  list.unshift(entry);
  const trimmed = list.slice(0, 30);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // If quota exceeded, keep latest 10
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed.slice(0, 10)));
  }
  return entry;
}

export function deleteAssessmentFromHistory(id: string): SavedAssessment[] {
  const next = loadHistory().filter((item) => item.id !== id);
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  return next;
}

export function exportReportAsJson(
  report: VoiceClassificationReport,
  results: ExerciseResult[]
): void {
  const payload = {
    exportedAt: new Date().toISOString(),
    app: 'Identificador de Voz — Analizador y Clasificador de Registro Vocal',
    report,
    exercises: results.map((r) => ({
      exerciseId: r.exerciseId,
      completed: r.completed,
      comfortRating: r.comfortRating,
      metrics: r.metrics,
    })),
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `reporte-vocal-${report.primaryCandidate.registerId}-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
