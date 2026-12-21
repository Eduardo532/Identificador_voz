import { AppStore } from '../state';

export function renderMicBanner(
  container: HTMLElement,
  store: AppStore,
  onStopAllInputs: () => void
): () => void {
  const render = () => {
    const state = store.getState();
    const isListening = state.micStatus === 'listening' || state.activeInputSource === 'simulator';
    const hasError = state.micStatus === 'error' && state.micError;

    if (!isListening && !hasError) {
      container.innerHTML = '';
      container.className = 'global-mic-banner hidden';
      return;
    }

    if (hasError && state.micError) {
      container.className = 'global-mic-banner error';
      container.innerHTML = `
        <div class="banner-content">
          <span class="status-dot error"></span>
          <span><strong>Audio:</strong> ${escapeHtml(state.micError.message)}</span>
        </div>
        <button type="button" class="btn btn-sm btn-ghost" data-action="dismiss-mic-error">Cerrar</button>
      `;
      container.querySelector('[data-action="dismiss-mic-error"]')?.addEventListener('click', () => {
        store.setState({ micStatus: 'idle', micError: null });
      });
      return;
    }

    const isSim = state.activeInputSource === 'simulator';
    container.className = `global-mic-banner ${isSim ? 'simulator' : 'recording'}`;
    container.innerHTML = `
      <div class="banner-content">
        <span class="status-dot pulse"></span>
        <span>
          ${
            isSim
              ? `<strong>Simulador vocal acústico activo</strong> (señal sintética procesada por YIN real — perfil ${escapeHtml(state.simulatorProfile)})`
              : '<strong>Micrófono escuchando localmente</strong> · Ningún audio sale de tu navegador'
          }
        </span>
      </div>
      <button type="button" class="btn btn-sm btn-danger" id="global-stop-mic-btn">
        Detener ${isSim ? 'simulador' : 'micrófono'}
      </button>
    `;
    container.querySelector('#global-stop-mic-btn')?.addEventListener('click', onStopAllInputs);
  };

  render();
  return store.subscribe(render);
}

export function escapeHtml(str: string): string {
  return str
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
