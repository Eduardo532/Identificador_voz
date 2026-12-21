import { SavedAssessment } from '../../storage/historyStore';
import { escapeHtml } from '../components/micBanner';
import { AppController } from '../controller';
import { AppStore } from '../state';

export function mountHistorySection(
  container: HTMLElement,
  store: AppStore,
  controller: AppController
): () => void {
  let compareIdA: string | null = null;
  let compareIdB: string | null = null;

  const render = () => {
    const history = store.getState().history;
    if (history.length >= 2) {
      if (!compareIdA || !history.some((h) => h.id === compareIdA)) {
        compareIdA = history[1].id;
      }
      if (!compareIdB || !history.some((h) => h.id === compareIdB)) {
        compareIdB = history[0].id;
      }
    }

    const entryA = history.find((h) => h.id === compareIdA) ?? null;
    const entryB = history.find((h) => h.id === compareIdB) ?? null;

    container.innerHTML = `
      <section class="section-stack">
        <div class="card">
          <h2>Historial Local de Evaluaciones</h2>
          <p class="muted">Tus sesiones se guardan únicamente en el almacenamiento local (<code>localStorage</code>) de este navegador.</p>

          ${
            history.length === 0
              ? `<div class="empty-state">
                  <p class="muted">No hay evaluaciones guardadas todavía. Al calcular resultados se guardarán automáticamente aquí.</p>
                </div>`
              : `<div class="history-list">
                  ${history
                    .map(
                      (item) => `
                    <div class="history-item">
                      <div>
                        <strong>${escapeHtml(item.report.primaryCandidate.name)} (${item.report.confidencePct}% confianza)</strong>
                        <div class="muted small">
                          ${new Date(item.createdAt).toLocaleString('es-ES')} ·
                          Extensión: ${item.report.extension.minNote}–${item.report.extension.maxNote} ·
                          Tesitura: ${item.report.comfortableTessitura.minNote}–${item.report.comfortableTessitura.maxNote} ·
                          Afinación: ${item.report.stabilityMetrics.overallInTunePct.toFixed(0)}%
                        </div>
                      </div>
                      <div class="btn-group">
                        <button type="button" class="btn btn-sm btn-outline" data-load-id="${item.id}">Cargar informe</button>
                        <button type="button" class="btn btn-sm btn-ghost" data-del-id="${item.id}">Eliminar</button>
                      </div>
                    </div>
                  `
                    )
                    .join('')}
                </div>`
          }
        </div>

        <div class="card">
          <h3>Comparador Lado a Lado</h3>
          ${
            history.length < 2
              ? '<p class="muted">Guarda al menos 2 evaluaciones para comparar progreso en extensión, estabilidad y confianza.</p>'
              : `
                <div class="comparator-selectors">
                  <div>
                    <label for="compare-a">Evaluación A (referencia):</label>
                    <select id="compare-a" class="input-select">
                      ${history
                        .map(
                          (h) =>
                            `<option value="${h.id}" ${h.id === compareIdA ? 'selected' : ''}>${escapeHtml(h.report.primaryCandidate.name)} · ${new Date(h.createdAt).toLocaleString('es-ES')}</option>`
                        )
                        .join('')}
                    </select>
                  </div>
                  <div>
                    <label for="compare-b">Evaluación B (comparada):</label>
                    <select id="compare-b" class="input-select">
                      ${history
                        .map(
                          (h) =>
                            `<option value="${h.id}" ${h.id === compareIdB ? 'selected' : ''}>${escapeHtml(h.report.primaryCandidate.name)} · ${new Date(h.createdAt).toLocaleString('es-ES')}</option>`
                        )
                        .join('')}
                    </select>
                  </div>
                </div>
                ${entryA && entryB ? renderComparisonTable(entryA, entryB) : ''}
              `
          }
        </div>
      </section>
    `;

    container.querySelectorAll<HTMLElement>('[data-load-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const entry = history.find((h) => h.id === btn.dataset.loadId);
        if (entry) {
          controller.reloadSavedAssessment(entry);
        }
      });
    });

    container.querySelectorAll<HTMLElement>('[data-del-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.delId) {
          controller.deleteSavedAssessment(btn.dataset.delId);
        }
      });
    });

    container.querySelector('#compare-a')?.addEventListener('change', (e) => {
      compareIdA = (e.target as HTMLSelectElement).value;
      render();
    });
    container.querySelector('#compare-b')?.addEventListener('change', (e) => {
      compareIdB = (e.target as HTMLSelectElement).value;
      render();
    });
  };

  render();
  return store.subscribe(render);
}

function renderComparisonTable(a: SavedAssessment, b: SavedAssessment): string {
  const spanDiff = b.report.extension.semitonesSpan - a.report.extension.semitonesSpan;
  const stabilityDiff =
    b.report.stabilityMetrics.overallInTunePct - a.report.stabilityMetrics.overallInTunePct;
  const stdDiff =
    b.report.stabilityMetrics.overallCentsStdDev - a.report.stabilityMetrics.overallCentsStdDev;
  const confDiff = b.report.confidencePct - a.report.confidencePct;

  const fmtDelta = (val: number, unit: string, invertGood = false) => {
    const sign = val > 0 ? '+' : '';
    const isGood = invertGood ? val < 0 : val > 0;
    const cls = Math.abs(val) < 0.05 ? 'muted' : isGood ? 'delta-pos' : 'delta-neg';
    return `<span class="${cls}">${sign}${val.toFixed(1)} ${unit}</span>`;
  };

  return `
    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th>Métrica</th>
            <th>Evaluación A</th>
            <th>Evaluación B</th>
            <th>Diferencia (B − A)</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Registro estimado</td>
            <td>${escapeHtml(a.report.primaryCandidate.name)}</td>
            <td>${escapeHtml(b.report.primaryCandidate.name)}</td>
            <td>${a.report.primaryCandidate.registerId === b.report.primaryCandidate.registerId ? 'Coincide' : 'Cambio de candidato'}</td>
          </tr>
          <tr>
            <td>Extensión vocal</td>
            <td>${a.report.extension.minNote}–${a.report.extension.maxNote} (${a.report.extension.semitonesSpan} st)</td>
            <td>${b.report.extension.minNote}–${b.report.extension.maxNote} (${b.report.extension.semitonesSpan} st)</td>
            <td>${fmtDelta(spanDiff, 'semitonos')}</td>
          </tr>
          <tr>
            <td>Tesitura cómoda</td>
            <td>${a.report.comfortableTessitura.minNote}–${a.report.comfortableTessitura.maxNote}</td>
            <td>${b.report.comfortableTessitura.minNote}–${b.report.comfortableTessitura.maxNote}</td>
            <td>Centro ${a.report.comfortableTessitura.centerNote} → ${b.report.comfortableTessitura.centerNote}</td>
          </tr>
          <tr>
            <td>Afinación (±25 cents)</td>
            <td>${a.report.stabilityMetrics.overallInTunePct.toFixed(1)}%</td>
            <td>${b.report.stabilityMetrics.overallInTunePct.toFixed(1)}%</td>
            <td>${fmtDelta(stabilityDiff, '%')}</td>
          </tr>
          <tr>
            <td>Desviación σ (menor es mejor)</td>
            <td>${a.report.stabilityMetrics.overallCentsStdDev.toFixed(1)} c</td>
            <td>${b.report.stabilityMetrics.overallCentsStdDev.toFixed(1)} c</td>
            <td>${fmtDelta(stdDiff, 'cents', true)}</td>
          </tr>
          <tr>
            <td>Confianza</td>
            <td>${a.report.confidencePct}%</td>
            <td>${b.report.confidencePct}%</td>
            <td>${fmtDelta(confDiff, '%')}</td>
          </tr>
        </tbody>
      </table>
    </div>
  `;
}
