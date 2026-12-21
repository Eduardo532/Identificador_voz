import { PitchFrame } from '../../dsp/signalAnalysis';
import { drawNoteHistogramChart, drawRegisterScoresChart } from '../components/charts';
import { escapeHtml } from '../components/micBanner';
import { InteractivePianoKeyboard } from '../components/pianoKeyboard';
import { AppController } from '../controller';
import { AppStore } from '../state';
import { ReferenceSynthesizer } from '../../audio/synthesizer';

export function mountResultsSection(
  container: HTMLElement,
  store: AppStore,
  controller: AppController,
  synth: ReferenceSynthesizer
): () => void {
  let piano: InteractivePianoKeyboard | null = null;

  const render = () => {
    const state = store.getState();
    const report = state.report;

    if (!report) {
      container.innerHTML = `
        <section class="card empty-state">
          <h2>Resultados de Clasificación Vocal</h2>
          <p class="muted">
            Todavía no hay una clasificación calculada. Completa al menos un par de ejercicios en
            <strong>Evaluación vocal</strong> (idealmente los 6) para generar tu informe acústico.
          </p>
          <button type="button" class="btn btn-primary" id="results-go-eval-btn">
            Ir a Evaluación vocal
          </button>
        </section>
      `;
      container.querySelector('#results-go-eval-btn')?.addEventListener('click', () => {
        controller.navigate('evaluacion');
      });
      piano = null;
      return;
    }

    const allSamples = Object.values(state.exerciseResults).flatMap((r) => r.samples);

    container.innerHTML = `
      <section class="section-stack">
        <div class="alert alert-info">
          <strong>Estimación acústica orientativa:</strong> ${escapeHtml(report.isOrientativeDisclaimer)}
        </div>

        ${
          report.isAmbiguous && report.ambiguityReason
            ? `<div class="alert alert-warning">
                <strong>Resultado orientativo con confianza moderada/baja:</strong> ${escapeHtml(report.ambiguityReason)}
                Revisa los candidatos probables abajo en lugar de tomar una única etiqueta como definitiva.
              </div>`
            : ''
        }

        <div class="section-grid">
          <div class="card result-hero">
            <div class="eyebrow">Registro vocal estimado (${report.primaryCandidate.group})</div>
            <div class="result-title-row">
              <h2>${escapeHtml(report.primaryCandidate.name)}</h2>
              <span class="confidence-badge">Confianza: ${report.confidencePct}%</span>
            </div>
            <p class="muted">
              Basado en ${report.completedExercisesCount}/${report.totalExercisesCount} ejercicios completados
              (${report.totalSamples} muestras vocales válidas).
            </p>

            <div class="kpi-grid compact">
              <div class="kpi-card">
                <span>Extensión vocal</span>
                <strong>${report.extension.minNote} – ${report.extension.maxNote}</strong>
                <small>${Math.round(report.extension.minHz)}–${Math.round(report.extension.maxHz)} Hz (${report.extension.semitonesSpan} st)</small>
              </div>
              <div class="kpi-card">
                <span>Tesitura cómoda</span>
                <strong>${report.comfortableTessitura.minNote} – ${report.comfortableTessitura.maxNote}</strong>
                <small>Centro: ${report.comfortableTessitura.centerNote} (${Math.round(report.comfortableTessitura.centerHz)} Hz)</small>
              </div>
              <div class="kpi-card">
                <span>Zona de transición</span>
                <strong>${escapeHtml(report.estimatedTransitionZone.label)}</strong>
                <small>Pasaje estimado</small>
              </div>
              <div class="kpi-card">
                <span>Estabilidad global</span>
                <strong>${report.stabilityMetrics.overallInTunePct.toFixed(0)}% (±25c)</strong>
                <small>σ = ${report.stabilityMetrics.overallCentsStdDev.toFixed(1)} cents</small>
              </div>
            </div>

            <div class="btn-group">
              <button type="button" class="btn btn-primary" id="results-export-btn">Exportar informe JSON</button>
              <button type="button" class="btn btn-outline" id="results-repeat-btn">Repetir pruebas</button>
              <button type="button" class="btn btn-ghost" id="results-history-btn">Ver historial</button>
            </div>
          </div>

          <div class="card">
            <h3>Candidatos más probables</h3>
            <p class="muted small">Ponderación explícita: 55% tesitura cómoda · 20% extensión · 15% estabilidad · 10% pasaje.</p>
            <div class="candidates-list">
              ${report.topCandidates
                .map(
                  (c, idx) => `
                <div class="candidate-row ${idx === 0 ? 'top' : ''}">
                  <div class="candidate-head">
                    <strong>#${idx + 1} ${escapeHtml(c.name)} <small class="muted">(${c.group})</small></strong>
                    <strong>${c.totalScore.toFixed(1)} pts</strong>
                  </div>
                  <div class="candidate-meta">
                    Tesitura típica: ${escapeHtml(c.typicalTessitura)} · Extensión típica: ${escapeHtml(c.typicalExtension)}
                  </div>
                  <div class="candidate-subscores">
                    <span>Tesitura: ${c.tessituraScore.toFixed(0)}%</span>
                    <span>Extensión: ${c.extensionScore.toFixed(0)}%</span>
                    <span>Estabilidad: ${c.stabilityScore.toFixed(0)}%</span>
                    <span>Pasaje: ${c.passaggioScore.toFixed(0)}%</span>
                  </div>
                </div>
              `
                )
                .join('')}
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h3>Teclado de Piano Interactivo (C2–C6)</h3>
              <p class="muted">Pulsa cualquier tecla para escuchar la referencia. Si activas el micrófono, tu nota en vivo se iluminará en el teclado.</p>
            </div>
            <button type="button" class="btn btn-sm ${state.micStatus === 'listening' ? 'btn-danger' : 'btn-outline'}" id="results-live-mic-btn">
              ${state.micStatus === 'listening' ? 'Detener micrófono' : 'Activar micrófono en vivo'}
            </button>
          </div>
          <div id="results-piano-mount"></div>
        </div>

        <div class="section-grid">
          <div class="card">
            <h3>Afinidad por Registro Vocal</h3>
            <canvas id="results-scores-canvas" class="chart-canvas"></canvas>
          </div>
          <div class="card">
            <h3>Distribución de Notas de la Sesión</h3>
            <canvas id="results-hist-canvas" class="chart-canvas"></canvas>
          </div>
        </div>

        <div class="section-grid">
          <div class="card">
            <h3>Notas Más Estables</h3>
            ${
              report.stabilityMetrics.mostStableNotes.length > 0
                ? `<ul class="stable-notes-list">
                    ${report.stabilityMetrics.mostStableNotes
                      .map(
                        (n) => `<li>
                        <strong>${escapeHtml(n.noteName)} (${escapeHtml(n.latinName)})</strong>
                        <span>${n.frequencyHz.toFixed(1)} Hz · ${n.inTunePct.toFixed(0)}% afinada · σ ${n.centsStdDev.toFixed(1)} cents (${n.sampleCount} muestras)</span>
                      </li>`
                      )
                      .join('')}
                  </ul>`
                : '<p class="muted">No hubo suficientes repeticiones sostenidas por nota para destacar.</p>'
            }
          </div>

          <div class="card">
            <h3>Recomendaciones Personalizadas</h3>
            <ul class="recommendations-list">
              ${report.recommendations.map((rec) => `<li>${escapeHtml(rec)}</li>`).join('')}
            </ul>
          </div>
        </div>
      </section>
    `;

    const pianoMount = container.querySelector('#results-piano-mount') as HTMLElement | null;
    if (pianoMount) {
      piano = new InteractivePianoKeyboard(pianoMount, synth);
      piano.updateHighlights({
        extensionMinMidi: report.extension.minMidi,
        extensionMaxMidi: report.extension.maxMidi,
        tessituraMinMidi: report.comfortableTessitura.minMidi,
        tessituraMaxMidi: report.comfortableTessitura.maxMidi,
        liveMidi: state.latestFrame?.voiced ? state.latestFrame.note?.midi ?? null : null,
      });
    }

    const scoresCanvas = container.querySelector('#results-scores-canvas') as HTMLCanvasElement | null;
    if (scoresCanvas) {
      drawRegisterScoresChart(scoresCanvas, report.allScores);
    }
    const histCanvas = container.querySelector('#results-hist-canvas') as HTMLCanvasElement | null;
    if (histCanvas) {
      drawNoteHistogramChart(
        histCanvas,
        allSamples,
        report.comfortableTessitura.minMidi,
        report.comfortableTessitura.maxMidi
      );
    }

    container.querySelector('#results-export-btn')?.addEventListener('click', () => {
      controller.exportCurrentReport();
    });
    container.querySelector('#results-repeat-btn')?.addEventListener('click', () => {
      controller.resetAllSession();
      controller.navigate('evaluacion');
    });
    container.querySelector('#results-history-btn')?.addEventListener('click', () => {
      controller.navigate('historial');
    });
    container.querySelector('#results-live-mic-btn')?.addEventListener('click', async () => {
      if (store.getState().micStatus === 'listening') {
        controller.stopAllInputs();
      } else {
        await controller.startMic();
      }
    });
  };

  const onLiveFrame = (frame: PitchFrame) => {
    if (!piano) return;
    piano.updateLiveMidi(frame.voiced ? frame.note?.midi ?? null : null);
  };

  render();
  const unsub = store.subscribe(render);
  const unsubFrames = store.subscribeFrames(onLiveFrame);

  return () => {
    unsub();
    unsubFrames();
  };
}
