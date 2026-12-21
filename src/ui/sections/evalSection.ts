import { PitchFrame } from '../../dsp/signalAnalysis';
import {
  ComfortRating,
  EXERCISE_DEFINITIONS,
  getExerciseById,
  VOWEL_LIST,
  VowelSymbol,
} from '../../exercises/exerciseDefinitions';
import { drawRealtimePitchChart } from '../components/charts';
import { escapeHtml } from '../components/micBanner';
import { AppController } from '../controller';
import { AppStore } from '../state';

export function mountEvalSection(
  container: HTMLElement,
  store: AppStore,
  controller: AppController
): () => void {
  let activeVowel: VowelSymbol = 'A';

  const render = () => {
    const state = store.getState();
    const def = getExerciseById(state.activeExerciseId);
    const res = state.exerciseResults[state.activeExerciseId];
    const completedCount = Object.values(state.exerciseResults).filter((r) => r.completed).length;
    const totalValidSamples = Object.values(state.exerciseResults).reduce(
      (acc, r) => acc + r.samples.length,
      0
    );
    const progressPct = Math.round((completedCount / EXERCISE_DEFINITIONS.length) * 100);

    container.innerHTML = `
      <section class="eval-layout">
        <div class="card">
          <div class="eval-header">
            <div>
              <h2>Evaluación Vocal Guiada</h2>
              <p class="muted">Completa las 6 pruebas a tu ritmo. El análisis ocurre 100% en tu navegador.</p>
            </div>
            <div class="global-progress">
              <span>Progreso global: <strong>${completedCount}/6 ejercicios</strong></span>
              <div class="progress-bar"><div class="progress-fill" style="width: ${progressPct}%"></div></div>
            </div>
          </div>

          <div class="exercise-stepper" role="tablist" aria-label="Ejercicios vocales">
            ${EXERCISE_DEFINITIONS.map((item) => {
              const r = state.exerciseResults[item.id];
              const isCurrent = item.id === state.activeExerciseId;
              const statusClass = r.completed
                ? 'done'
                : r.failedAttemptReason
                  ? 'warn'
                  : '';
              return `
                <button
                  type="button"
                  class="step-pill ${isCurrent ? 'active' : ''} ${statusClass}"
                  data-exercise-id="${item.id}"
                >
                  <span>${item.order}. ${escapeHtml(item.shortTitle)}</span>
                  <small>${r.completed ? '✓ Listo' : r.samples.length > 0 ? `${r.samples.length} m.` : 'Pendiente'}</small>
                </button>
              `;
            }).join('')}
          </div>
        </div>

        <div class="section-grid">
          <div class="card">
            <div class="card-header">
              <div>
                <h3>${escapeHtml(def.title)}</h3>
                <p class="muted">${escapeHtml(def.goal)}</p>
              </div>
              <button type="button" class="btn btn-outline btn-sm" id="eval-play-ref-btn">
                ♪ Escuchar referencia
              </button>
            </div>

            <p class="instruction-text">${escapeHtml(def.instructions)}</p>
            <div class="alert alert-info small">
              <strong>Cuidado vocal:</strong> ${escapeHtml(def.vocalCareTip)}
            </div>

            ${
              def.id === 'sustained_note'
                ? `<div class="progress-wrap">
                    <div class="progress-label">Tiempo sostenido detectado: <strong id="eval-sustained-sec">${res.metrics.voicedDurationSec.toFixed(1)}</strong> / 4.0 s</div>
                    <div class="progress-bar"><div class="progress-fill" id="eval-sustained-bar" style="width: ${Math.min(100, (res.metrics.voicedDurationSec / 4) * 100)}%"></div></div>
                  </div>`
                : ''
            }

            ${
              def.id === 'vowel_test'
                ? `<div class="vowel-selector">
                    <span>Selecciona la vocal que estás cantando:</span>
                    <div class="btn-group">
                      ${VOWEL_LIST.map(
                        (v) => `
                        <button type="button" class="btn btn-sm ${activeVowel === v ? 'btn-primary' : 'btn-outline'}" data-vowel="${v}">
                          Vocal ${v} <small id="vowel-count-${v}">(${res.samples.filter((s) => s.vowel === v).length})</small>
                        </button>`
                      ).join('')}
                    </div>
                  </div>`
                : ''
            }

            ${
              def.id === 'comfortable_tessitura'
                ? `<div class="comfort-selector">
                    <span>¿Cómo sentiste esta franja vocal?</span>
                    <div class="btn-group">
                      ${(
                        [
                          ['comoda', 'Cómoda'],
                          ['algo_exigente', 'Algo exigente'],
                          ['forzada', 'Forzada'],
                        ] as Array<[ComfortRating, string]>
                      )
                        .map(
                          ([val, label]) => `
                        <button type="button" class="btn btn-sm ${res.comfortRating === val ? 'btn-primary' : 'btn-outline'}" data-comfort="${val}">
                          ${label}
                        </button>`
                        )
                        .join('')}
                    </div>
                  </div>`
                : ''
            }

            <div class="recording-controls">
              ${
                state.isRecordingExercise
                  ? `<button type="button" class="btn btn-danger" id="eval-stop-rec-btn">
                      ■ Finalizar captura del ejercicio
                    </button>`
                  : `<button type="button" class="btn btn-primary" id="eval-start-mic-rec-btn">
                      ● Grabar con micrófono
                    </button>
                    <button type="button" class="btn btn-outline" id="eval-start-sim-rec-btn">
                      Simular (${escapeHtml(state.simulatorProfile)})
                    </button>`
              }
              <label class="btn btn-ghost file-upload-btn">
                Analizar archivo local (.wav/.mp3/.m4a/.ogg)
                <input type="file" id="eval-file-input" accept=".wav,.mp3,.m4a,.ogg,audio/*" hidden />
              </label>
            </div>

            ${
              res.failedAttemptReason
                ? `<div class="alert alert-warning">
                    <strong>Intento incompleto o con ruido:</strong> ${escapeHtml(res.failedAttemptReason)}
                  </div>`
                : res.completed
                  ? `<div class="alert alert-success">
                      <strong>Ejercicio validado:</strong> ${res.metrics.sampleCount} muestras ·
                      Rango ${res.metrics.minNote ?? '--'}–${res.metrics.maxNote ?? '--'} ·
                      Afinación ±25 cents: ${res.metrics.inTunePct?.toFixed(0) ?? '--'}%
                      (σ = ${res.metrics.centsStdDev?.toFixed(1) ?? '--'} cents).
                    </div>`
                  : ''
            }
          </div>

          <div class="card">
            <h3>Monitor Acústico en Vivo</h3>
            <div class="live-monitor-grid">
              <div class="kpi-mini"><span>Nota</span><strong id="eval-live-note">--</strong></div>
              <div class="kpi-mini"><span>Frecuencia</span><strong id="eval-live-hz">-- Hz</strong></div>
              <div class="kpi-mini"><span>Cents</span><strong id="eval-live-cents">--</strong></div>
              <div class="kpi-mini"><span>Claridad</span><strong id="eval-live-clarity">-- %</strong></div>
              <div class="kpi-mini"><span>Muestras</span><strong id="eval-live-samples">${res.samples.length}</strong></div>
            </div>

            <canvas id="eval-realtime-canvas" class="chart-canvas"></canvas>

            <div class="footer-actions split">
              <button type="button" class="btn btn-outline" id="eval-next-ex-btn">
                Siguiente ejercicio →
              </button>
              <button type="button" class="btn btn-primary" id="eval-finish-btn" ${totalValidSamples < 10 ? 'disabled' : ''}>
                Calcular clasificación y ver resultados
              </button>
            </div>
          </div>
        </div>
      </section>
    `;

    container.querySelectorAll<HTMLElement>('[data-exercise-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.exerciseId as typeof state.activeExerciseId;
        controller.selectExercise(id);
      });
    });

    container.querySelector('#eval-play-ref-btn')?.addEventListener('click', () => {
      controller.playExerciseReference(state.activeExerciseId);
    });

    container.querySelectorAll<HTMLElement>('[data-vowel]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeVowel = btn.dataset.vowel as VowelSymbol;
        controller.setActiveVowel(activeVowel);
        render();
      });
    });

    container.querySelectorAll<HTMLElement>('[data-comfort]').forEach((btn) => {
      btn.addEventListener('click', () => {
        controller.setComfortRating(btn.dataset.comfort as ComfortRating);
      });
    });

    container.querySelector('#eval-start-mic-rec-btn')?.addEventListener('click', () => {
      void controller.startExerciseRecording(false);
    });
    container.querySelector('#eval-start-sim-rec-btn')?.addEventListener('click', () => {
      void controller.startExerciseRecording(true);
    });
    container.querySelector('#eval-stop-rec-btn')?.addEventListener('click', () => {
      controller.stopExerciseRecording();
    });

    container.querySelector('#eval-file-input')?.addEventListener('change', async (e) => {
      const input = e.target as HTMLInputElement;
      const file = input.files?.[0];
      if (file) {
        await controller.analyzeUploadedFile(file);
        input.value = '';
      }
    });

    container.querySelector('#eval-next-ex-btn')?.addEventListener('click', () => {
      const idx = EXERCISE_DEFINITIONS.findIndex((e) => e.id === state.activeExerciseId);
      const next = EXERCISE_DEFINITIONS[(idx + 1) % EXERCISE_DEFINITIONS.length];
      controller.selectExercise(next.id);
    });

    container.querySelector('#eval-finish-btn')?.addEventListener('click', () => {
      controller.computeAndShowResults();
    });

    updateLiveMonitor(store.getState().latestFrame);
  };

  const updateLiveMonitor = (frame: PitchFrame | null) => {
    const noteEl = container.querySelector('#eval-live-note');
    const hzEl = container.querySelector('#eval-live-hz');
    const centsEl = container.querySelector('#eval-live-cents');
    const clarityEl = container.querySelector('#eval-live-clarity');
    const samplesEl = container.querySelector('#eval-live-samples');
    const canvas = container.querySelector('#eval-realtime-canvas') as HTMLCanvasElement | null;

    if (canvas) {
      drawRealtimePitchChart(canvas, store.getState().tunerHistory);
    }

    const recorderStats = controller.getActiveRecorderStats();
    if (recorderStats && samplesEl) {
      samplesEl.textContent = String(recorderStats.sampleCount);
      const susEl = container.querySelector('#eval-sustained-sec');
      const susBar = container.querySelector('#eval-sustained-bar') as HTMLElement | null;
      if (susEl && susBar) {
        susEl.textContent = recorderStats.sustainedSeconds.toFixed(1);
        susBar.style.width = `${Math.min(100, (recorderStats.sustainedSeconds / 4) * 100)}%`;
      }
      for (const v of VOWEL_LIST) {
        const vEl = container.querySelector(`#vowel-count-${v}`);
        if (vEl) {
          vEl.textContent = `(${recorderStats.vowelCounts[v]})`;
        }
      }
    }

    if (!frame || !noteEl || !hzEl || !centsEl || !clarityEl) return;
    clarityEl.textContent = `${Math.round(frame.clarity * 100)} %`;
    if (frame.voiced && frame.frequencyHz && frame.note) {
      noteEl.textContent = `${frame.note.noteName} (${frame.note.latinName})`;
      hzEl.textContent = `${frame.frequencyHz.toFixed(1)} Hz`;
      centsEl.textContent = `${frame.note.cents > 0 ? '+' : ''}${frame.note.cents} c`;
    } else {
      noteEl.textContent = '--';
      hzEl.textContent = '-- Hz';
      centsEl.textContent = '--';
    }
  };

  render();
  const unsub = store.subscribe(render);
  const unsubFrames = store.subscribeFrames(updateLiveMonitor);

  return () => {
    unsub();
    unsubFrames();
  };
}
