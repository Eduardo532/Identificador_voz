import { DspCheckResult, runDspSelfVerification } from '../../dsp/dspVerification';
import { frequencyToNoteInfo } from '../../dsp/musicTheory';
import { EXERCISE_DEFINITIONS } from '../../exercises/exerciseDefinitions';
import { percentile } from '../../exercises/exerciseRunner';
import { drawNoteHistogramChart, drawSessionContourChart } from '../components/charts';
import { escapeHtml } from '../components/micBanner';
import { AppController } from '../controller';
import { AppStore } from '../state';

export function mountAnalysisSection(
  container: HTMLElement,
  store: AppStore,
  controller: AppController
): () => void {
  let dspChecks: DspCheckResult[] | null = null;

  const render = () => {
    const state = store.getState();
    const resultsList = EXERCISE_DEFINITIONS.map((def) => state.exerciseResults[def.id]);
    const allSamples = resultsList.flatMap((r) => r.samples);

    const freqs = allSamples.map((s) => s.frequencyHz).sort((a, b) => a - b);
    const medianHz = freqs.length > 0 ? percentile(freqs, 0.5) : null;
    const medianNote = medianHz ? frequencyToNoteInfo(medianHz).noteName : '--';

    const centsArr = allSamples.map((s) => s.cents);
    const meanCents =
      centsArr.length > 0 ? centsArr.reduce((a, b) => a + b, 0) / centsArr.length : 0;
    const stdCents =
      centsArr.length > 0
        ? Math.sqrt(centsArr.reduce((a, c) => a + (c - meanCents) ** 2, 0) / centsArr.length)
        : null;
    const inTunePct =
      centsArr.length > 0
        ? (centsArr.filter((c) => Math.abs(c) <= 25).length / centsArr.length) * 100
        : null;
    const meanClarity =
      allSamples.length > 0
        ? (allSamples.reduce((a, s) => a + s.clarity, 0) / allSamples.length) * 100
        : null;

    container.innerHTML = `
      <section class="section-stack">
        <div class="card">
          <div class="card-header">
            <div>
              <h2>Análisis Acústico de la Sesión</h2>
              <p class="muted">Métricas objetivas de frecuencia fundamental, afinación y distribución tonal.</p>
            </div>
            <button type="button" class="btn btn-primary" id="analysis-calc-btn" ${allSamples.length < 5 ? 'disabled' : ''}>
              Ir a Resultados y Clasificación →
            </button>
          </div>

          <div class="kpi-grid">
            <div class="kpi-card"><span>Muestras válidas</span><strong>${allSamples.length}</strong></div>
            <div class="kpi-card"><span>F0 mediana</span><strong>${medianHz ? `${medianHz.toFixed(1)} Hz (${medianNote})` : '--'}</strong></div>
            <div class="kpi-card"><span>Afinación (±25 cents)</span><strong>${inTunePct !== null ? `${inTunePct.toFixed(1)} %` : '--'}</strong></div>
            <div class="kpi-card"><span>Desviación σ</span><strong>${stdCents !== null ? `${stdCents.toFixed(1)} cents` : '--'}</strong></div>
            <div class="kpi-card"><span>Claridad YIN media</span><strong>${meanClarity !== null ? `${meanClarity.toFixed(1)} %` : '--'}</strong></div>
          </div>
        </div>

        <div class="section-grid">
          <div class="card">
            <h3>Contorno Temporal de Frecuencia</h3>
            <canvas id="analysis-contour-canvas" class="chart-canvas"></canvas>
          </div>
          <div class="card">
            <h3>Histograma de Notas Producidas</h3>
            <canvas id="analysis-histogram-canvas" class="chart-canvas"></canvas>
          </div>
        </div>

        <div class="card">
          <h3>Comparativa por Ejercicio</h3>
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Ejercicio</th>
                  <th>Estado</th>
                  <th>Muestras</th>
                  <th>Mín – Máx</th>
                  <th>Mediana</th>
                  <th>Afinación ±25c</th>
                  <th>σ (cents)</th>
                  <th>Detalle</th>
                </tr>
              </thead>
              <tbody>
                ${EXERCISE_DEFINITIONS.map((def) => {
                  const r = state.exerciseResults[def.id];
                  const m = r.metrics;
                  let detail = '--';
                  if (r.comfortRating) detail = `Comodidad: ${r.comfortRating}`;
                  if (m.vowelStats) {
                    const covered = m.vowelStats.filter((v) => v.sampleCount > 0).map((v) => v.vowel);
                    detail = `Vocales: ${covered.join(', ') || 'ninguna'}`;
                  }
                  return `
                    <tr>
                      <td>${escapeHtml(def.shortTitle)}</td>
                      <td>
                        <span class="badge ${r.completed ? 'badge-success' : r.failedAttemptReason ? 'badge-warn' : 'badge-muted'}">
                          ${r.completed ? 'Completado' : r.failedAttemptReason ? 'Revisar' : 'Pendiente'}
                        </span>
                      </td>
                      <td>${m.sampleCount}</td>
                      <td>${m.minNote && m.maxNote ? `${m.minNote}–${m.maxNote}` : '--'}</td>
                      <td>${m.medianNote ?? '--'}</td>
                      <td>${m.inTunePct !== null ? `${m.inTunePct.toFixed(0)}%` : '--'}</td>
                      <td>${m.centsStdDev !== null ? m.centsStdDev.toFixed(1) : '--'}</td>
                      <td>${escapeHtml(detail)}</td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h3>Verificación del Motor DSP (YIN + Teoría Musical)</h3>
              <p class="muted">Ejecuta en tu navegador la batería de validación sobre tonos puros, armónicos dominantes y rechazo de ruido.</p>
            </div>
            <button type="button" class="btn btn-outline" id="run-dsp-verify-btn">
              Ejecutar verificación DSP
            </button>
          </div>

          <div id="dsp-verify-results">
            ${
              dspChecks
                ? `<ul class="verify-list">
                    ${dspChecks
                      .map(
                        (c) => `<li class="${c.passed ? 'pass' : 'fail'}">
                        <strong>${c.passed ? '✓ PASS' : '✕ FAIL'} · ${escapeHtml(c.name)}</strong>
                        <span>${escapeHtml(c.detail)}</span>
                      </li>`
                      )
                      .join('')}
                  </ul>`
                : '<p class="muted small">Pulsa "Ejecutar verificación DSP" para probar el detector YIN con señales sintéticas locales.</p>'
            }
          </div>
        </div>
      </section>
    `;

    const contourCanvas = container.querySelector('#analysis-contour-canvas') as HTMLCanvasElement | null;
    if (contourCanvas) {
      const contourPoints =
        allSamples.length > 0
          ? (() => {
              const t0 = allSamples[0].timestampMs;
              return allSamples.map((s) => ({
                tSec: (s.timestampMs - t0) / 1000,
                hz: s.frequencyHz,
                midi: s.midi,
                cents: s.cents,
              }));
            })()
          : state.reloadedContour ?? [];
      drawSessionContourChart(contourCanvas, contourPoints);
    }

    const histCanvas = container.querySelector('#analysis-histogram-canvas') as HTMLCanvasElement | null;
    if (histCanvas) {
      drawNoteHistogramChart(
        histCanvas,
        allSamples,
        state.report?.comfortableTessitura.minMidi,
        state.report?.comfortableTessitura.maxMidi
      );
    }

    container.querySelector('#analysis-calc-btn')?.addEventListener('click', () => {
      controller.computeAndShowResults();
    });

    container.querySelector('#run-dsp-verify-btn')?.addEventListener('click', () => {
      dspChecks = runDspSelfVerification(48000);
      render();
    });
  };

  render();
  return store.subscribe(render);
}
