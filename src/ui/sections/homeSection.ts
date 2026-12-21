import { SimulatorVoiceProfile } from '../../audio/voiceSimulator';
import { PitchFrame } from '../../dsp/signalAnalysis';
import { drawRealtimePitchChart } from '../components/charts';
import { AppController } from '../controller';
import { AppStore } from '../state';

export function mountHomeSection(
  container: HTMLElement,
  store: AppStore,
  controller: AppController
): () => void {
  const renderStatic = () => {
    const state = store.getState();
    const isMicOn = state.micStatus === 'listening';
    const isSimOn = state.activeInputSource === 'simulator';

    container.innerHTML = `
      <section class="section-grid">
        <div class="card hero-card">
          <div class="eyebrow">100% local en tu navegador · Algoritmo YIN + Web Audio API</div>
          <h1>Identificador y Clasificador de Registro Vocal</h1>
          <p class="lead">
            Analiza tu voz real mediante 6 pruebas guiadas para estimar tu frecuencia fundamental (F<sub>0</sub>),
            extensión vocal, tesitura cómoda, estabilidad de afinación y registro vocal probable.
          </p>

          <div class="alert alert-info">
            <strong>Enfoque acústico y cuidado vocal:</strong> Este sistema entrega una <em>estimación acústica orientativa</em>
            ponderando tu tesitura cómoda y estabilidad (no solo notas extremas). No reemplaza una evaluación foniátrica o pedagógica presencial.
            Nunca fuerces notas incómodas.
          </div>

          <div class="hero-actions">
            <button type="button" class="btn btn-primary" id="home-go-prep-btn">
              Comenzar preparación y evaluación
            </button>
            <button type="button" class="btn btn-secondary" id="home-go-eval-btn">
              Ir directo a los 6 ejercicios
            </button>
          </div>

          <div class="feature-pills">
            <span>Sin envío a servidores</span>
            <span>Sin autoselección previa</span>
            <span>Inmune a saltos de octava (YIN)</span>
            <span>Piano interactivo C2–C6</span>
          </div>
        </div>

        <div class="card tuner-card">
          <div class="card-header">
            <div>
              <h2>Afinador Vocal en Tiempo Real (Modo Libre)</h2>
              <p class="muted">Prueba tu voz libremente o usa el simulador vocal acústico.</p>
            </div>
            <div class="btn-group">
              <button type="button" class="btn ${isMicOn ? 'btn-danger' : 'btn-primary'}" id="tuner-mic-toggle">
                ${isMicOn ? 'Detener micrófono' : 'Activar micrófono'}
              </button>
              <button type="button" class="btn ${isSimOn ? 'btn-danger' : 'btn-outline'}" id="tuner-sim-toggle">
                ${isSimOn ? 'Detener simulador' : 'Simulador acústico'}
              </button>
            </div>
          </div>

          <div class="sim-bar">
            <label for="home-sim-profile">Perfil del simulador (para pruebas sin micrófono):</label>
            <select id="home-sim-profile" class="input-select">
              <option value="bajo" ${state.simulatorProfile === 'bajo' ? 'selected' : ''}>Bajo</option>
              <option value="baritono" ${state.simulatorProfile === 'baritono' ? 'selected' : ''}>Barítono</option>
              <option value="tenor" ${state.simulatorProfile === 'tenor' ? 'selected' : ''}>Tenor</option>
              <option value="contralto" ${state.simulatorProfile === 'contralto' ? 'selected' : ''}>Contralto</option>
              <option value="mezzosoprano" ${state.simulatorProfile === 'mezzosoprano' ? 'selected' : ''}>Mezzosoprano</option>
              <option value="soprano" ${state.simulatorProfile === 'soprano' ? 'selected' : ''}>Soprano</option>
            </select>
          </div>

          <div class="tuner-readout">
            <div class="tuner-note-box">
              <span class="tuner-note" id="tuner-note-main">--</span>
              <span class="tuner-latin" id="tuner-note-latin">Esperando voz</span>
            </div>
            <div class="tuner-metrics">
              <div><span class="metric-label">Frecuencia F0</span><strong id="tuner-hz">-- Hz</strong></div>
              <div><span class="metric-label">Desviación</span><strong id="tuner-cents">-- cents</strong></div>
              <div><span class="metric-label">Claridad YIN</span><strong id="tuner-clarity">-- %</strong></div>
              <div><span class="metric-label">Nivel</span><strong id="tuner-dbfs">-120 dBFS</strong></div>
            </div>
          </div>

          <div class="cents-meter" aria-label="Medidor de afinación en cents">
            <div class="cents-scale">
              <span>-50</span><span>-25</span><span>0</span><span>+25</span><span>+50</span>
            </div>
            <div class="cents-track">
              <div class="cents-center-zone"></div>
              <div class="cents-needle" id="tuner-cents-needle" style="left: 50%"></div>
            </div>
          </div>

          <canvas id="tuner-canvas" class="chart-canvas"></canvas>
        </div>
      </section>
    `;

    container.querySelector('#home-go-prep-btn')?.addEventListener('click', () => {
      controller.navigate('preparacion');
    });
    container.querySelector('#home-go-eval-btn')?.addEventListener('click', () => {
      controller.navigate('evaluacion');
    });
    container.querySelector('#tuner-mic-toggle')?.addEventListener('click', async () => {
      if (store.getState().micStatus === 'listening') {
        controller.stopAllInputs();
      } else {
        await controller.startMic();
      }
    });
    container.querySelector('#tuner-sim-toggle')?.addEventListener('click', () => {
      const s = store.getState();
      if (s.activeInputSource === 'simulator') {
        controller.stopAllInputs();
      } else {
        const select = container.querySelector('#home-sim-profile') as HTMLSelectElement | null;
        const profile = (select?.value ?? s.simulatorProfile) as SimulatorVoiceProfile;
        store.setState({ simulatorProfile: profile });
        controller.startSimulatorStream(profile, 'tuner');
      }
    });
    container.querySelector('#home-sim-profile')?.addEventListener('change', (e) => {
      const profile = (e.target as HTMLSelectElement).value as SimulatorVoiceProfile;
      store.setState({ simulatorProfile: profile });
    });

    updateTunerReadout(store.getState().latestFrame);
  };

  const updateTunerReadout = (frame: PitchFrame | null) => {
    const noteEl = container.querySelector('#tuner-note-main');
    const latinEl = container.querySelector('#tuner-note-latin');
    const hzEl = container.querySelector('#tuner-hz');
    const centsEl = container.querySelector('#tuner-cents');
    const clarityEl = container.querySelector('#tuner-clarity');
    const dbfsEl = container.querySelector('#tuner-dbfs');
    const needleEl = container.querySelector('#tuner-cents-needle') as HTMLElement | null;
    const canvas = container.querySelector('#tuner-canvas') as HTMLCanvasElement | null;

    if (canvas) {
      drawRealtimePitchChart(canvas, store.getState().tunerHistory);
    }

    if (!frame || !noteEl || !latinEl || !hzEl || !centsEl || !clarityEl || !dbfsEl || !needleEl) {
      return;
    }

    dbfsEl.textContent = `${frame.dbfs.toFixed(1)} dBFS`;
    clarityEl.textContent = `${Math.round(frame.clarity * 100)} %`;

    if (frame.voiced && frame.note && frame.frequencyHz) {
      noteEl.textContent = frame.note.noteName;
      latinEl.textContent = `${frame.note.latinName} · Octava ${frame.note.octave}`;
      hzEl.textContent = `${frame.frequencyHz.toFixed(2)} Hz`;
      const sign = frame.note.cents > 0 ? '+' : '';
      centsEl.textContent = `${sign}${frame.note.cents} cents`;
      const pct = 50 + (frame.note.cents / 50) * 48;
      needleEl.style.left = `${Math.max(2, Math.min(98, pct))}%`;
      needleEl.className =
        Math.abs(frame.note.cents) <= 15
          ? 'cents-needle in-tune'
          : Math.abs(frame.note.cents) <= 30
            ? 'cents-needle close'
            : 'cents-needle off';
    } else {
      noteEl.textContent = '--';
      latinEl.textContent =
        frame.rejectionReason === 'silence'
          ? 'Silencio / bajo puerta de ruido'
          : 'Sonido no tonal o inestable';
      hzEl.textContent = '-- Hz';
      centsEl.textContent = '-- cents';
      needleEl.style.left = '50%';
      needleEl.className = 'cents-needle';
    }
  };

  renderStatic();
  const unsubState = store.subscribe(renderStatic);
  const unsubFrames = store.subscribeFrames(updateTunerReadout);

  return () => {
    unsubState();
    unsubFrames();
  };
}
