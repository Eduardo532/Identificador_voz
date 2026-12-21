import { PitchFrame } from '../../dsp/signalAnalysis';
import { midiToHz, midiToNoteParts } from '../../dsp/musicTheory';
import { AppController } from '../controller';
import { AppStore } from '../state';

const BASE_NOTE_OPTIONS = [
  { midi: 48, label: 'C3 / Do3 (130.8 Hz)' },
  { midi: 52, label: 'E3 / Mi3 (164.8 Hz)' },
  { midi: 55, label: 'G3 / Sol3 (196.0 Hz)' },
  { midi: 60, label: 'C4 / Do4 (261.6 Hz)' },
  { midi: 64, label: 'E4 / Mi4 (329.6 Hz)' },
];

export function mountPrepSection(
  container: HTMLElement,
  store: AppStore,
  controller: AppController
): () => void {
  const render = () => {
    const state = store.getState();
    const isMicOn = state.micStatus === 'listening';
    const cal = state.calibrationResult;
    const baseParts = midiToNoteParts(state.baseReferenceMidi);

    container.innerHTML = `
      <section class="section-grid">
        <div class="card">
          <h2>Preparación y Cuidado Vocal</h2>
          <p class="muted">Antes de comenzar los 6 ejercicios, prepara tu entorno, postura y micrófono.</p>

          <ul class="checklist">
            <li><strong>Postura y respiración:</strong> Ponte de pie o sentado con espalda erguida, hombros sueltos y mandíbula relajada.</li>
            <li><strong>Calentamiento breve:</strong> Hidrátate con agua y realiza 20–30 segundos de zumbido labial o "mmm" suave antes de empezar.</li>
            <li><strong>Distancia al micrófono:</strong> Mantén 15–25 cm constantes y evita soplar directamente sobre la cápsula.</li>
            <li><strong>Sin forzar:</strong> Si alguna nota produce molestia, raspera o fatiga, detente de inmediato.</li>
          </ul>

          <div class="card-inset">
            <h3>Nota base opcional para referencias auditivas</h3>
            <p class="muted small">
              Esta nota solo ajusta la altura de las escalas guía reproducidas por el sintetizador para que te resulte cómodo cantar.
              <strong>Nunca condiciona ni sesga el algoritmo de clasificación vocal.</strong>
            </p>
            <div class="inline-controls">
              <select id="prep-base-note" class="input-select">
                ${BASE_NOTE_OPTIONS.map(
                  (opt) =>
                    `<option value="${opt.midi}" ${state.baseReferenceMidi === opt.midi ? 'selected' : ''}>${opt.label}</option>`
                ).join('')}
              </select>
              <button type="button" class="btn btn-outline" id="prep-play-base-btn">
                Escuchar ${baseParts.noteName} (${midiToHz(state.baseReferenceMidi).toFixed(1)} Hz)
              </button>
            </div>
          </div>
        </div>

        <div class="card">
          <h2>Prueba de Micrófono y Calibración de Ruido (2 s)</h2>
          <p class="muted">Comprueba tu nivel de entrada en dBFS y calibra el ruido de fondo en silencio.</p>

          <div class="btn-group">
            <button type="button" class="btn ${isMicOn ? 'btn-danger' : 'btn-primary'}" id="prep-mic-btn">
              ${isMicOn ? 'Detener micrófono' : 'Probar micrófono'}
            </button>
            <button type="button" class="btn btn-secondary" id="prep-calibrate-btn" ${state.isCalibrating ? 'disabled' : ''}>
              ${state.isCalibrating ? 'Calibrando en silencio (2 s)...' : 'Calibrar ruido ambiental (2 s)'}
            </button>
          </div>

          ${
            state.isCalibrating
              ? `<div class="progress-wrap">
                  <div class="progress-label">Mantén silencio durante 2 segundos... ${Math.round(state.calibrationProgress01 * 100)}%</div>
                  <div class="progress-bar"><div class="progress-fill" style="width: ${Math.round(state.calibrationProgress01 * 100)}%"></div></div>
                </div>`
              : ''
          }

          <div class="vu-section">
            <div class="vu-header">
              <span>Nivel de entrada en vivo</span>
              <strong id="prep-dbfs-value">-120.0 dBFS</strong>
            </div>
            <div class="vu-meter">
              <div class="vu-fill" id="prep-vu-fill" style="width: 0%"></div>
              <div class="vu-gate-marker" id="prep-gate-marker" style="left: ${dbfsToPercent(state.noiseGateDbFs)}%" title="Umbral puerta de ruido"></div>
            </div>
            <div class="vu-scale">
              <span>-80 dBFS</span>
              <span>Puerta actual: <strong id="prep-gate-label">${state.noiseGateDbFs} dBFS</strong></span>
              <span>0 dBFS</span>
            </div>
          </div>

          <div class="slider-row">
            <label for="prep-gate-slider">Ajuste manual puerta de silencio (${state.noiseGateDbFs} dBFS):</label>
            <input id="prep-gate-slider" type="range" min="-70" max="-22" step="1" value="${state.noiseGateDbFs}" />
          </div>

          ${
            cal
              ? `<div class="alert alert-success">
                  <strong>Calibración completada:</strong> Ruido promedio ${cal.ambientAvgDbFs.toFixed(1)} dBFS
                  (pico p90 ${cal.ambientPeakDbFs.toFixed(1)} dBFS) → puerta ajustada automáticamente a
                  <strong>${cal.recommendedGateDbFs} dBFS</strong>.
                </div>`
              : `<div class="alert alert-muted">Ejecuta la calibración de 2 s en silencio para adaptar la puerta de ruido a tu habitación.</div>`
          }

          <div class="footer-actions">
            <button type="button" class="btn btn-primary" id="prep-continue-btn">
              Continuar a Evaluación Vocal (6 ejercicios) →
            </button>
          </div>
        </div>
      </section>
    `;

    container.querySelector('#prep-base-note')?.addEventListener('change', (e) => {
      controller.setBaseReferenceMidi(Number((e.target as HTMLSelectElement).value));
    });
    container.querySelector('#prep-play-base-btn')?.addEventListener('click', () => {
      controller.playReferenceNote(store.getState().baseReferenceMidi);
    });
    container.querySelector('#prep-mic-btn')?.addEventListener('click', async () => {
      if (store.getState().micStatus === 'listening') {
        controller.stopAllInputs();
      } else {
        await controller.startMic();
      }
    });
    container.querySelector('#prep-calibrate-btn')?.addEventListener('click', () => {
      void controller.runNoiseCalibration();
    });
    container.querySelector('#prep-gate-slider')?.addEventListener('input', (e) => {
      controller.setNoiseGateDbFs(Number((e.target as HTMLInputElement).value));
    });
    container.querySelector('#prep-continue-btn')?.addEventListener('click', () => {
      controller.navigate('evaluacion');
    });

    updateMeter(store.getState().latestFrame);
  };

  const updateMeter = (frame: PitchFrame | null) => {
    const valEl = container.querySelector('#prep-dbfs-value');
    const fillEl = container.querySelector('#prep-vu-fill') as HTMLElement | null;
    if (!valEl || !fillEl) return;
    const dbfs = frame?.dbfs ?? -120;
    valEl.textContent = `${dbfs.toFixed(1)} dBFS`;
    fillEl.style.width = `${dbfsToPercent(dbfs)}%`;
  };

  render();
  const unsub = store.subscribe(render);
  const unsubFrames = store.subscribeFrames(updateMeter);

  return () => {
    unsub();
    unsubFrames();
  };
}

function dbfsToPercent(dbfs: number): number {
  return Math.max(0, Math.min(100, ((dbfs + 80) / 80) * 100));
}
