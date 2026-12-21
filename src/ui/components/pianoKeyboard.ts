import { ReferenceSynthesizer } from '../../audio/synthesizer';
import { getPianoRangeKeys } from '../../dsp/musicTheory';

export interface PianoHighlightOptions {
  extensionMinMidi?: number;
  extensionMaxMidi?: number;
  tessituraMinMidi?: number;
  tessituraMaxMidi?: number;
  liveMidi?: number | null;
}

/**
 * Interactive C2–C6 piano keyboard with play-on-click synthesis,
 * highlighting vocal extension, comfortable tessitura, extremes, and live sung pitch.
 */
export class InteractivePianoKeyboard {
  private readonly container: HTMLElement;
  private readonly synth: ReferenceSynthesizer;
  private readonly keys = getPianoRangeKeys(36, 84); // C2..C6
  private keyElements = new Map<number, HTMLElement>();
  private highlights: PianoHighlightOptions = {};

  constructor(container: HTMLElement, synth: ReferenceSynthesizer) {
    this.container = container;
    this.synth = synth;
    this.buildDom();
  }

  private buildDom(): void {
    const whiteKeys = this.keys.filter((k) => !k.isSharp);
    const totalWhites = whiteKeys.length;

    const wrapper = document.createElement('div');
    wrapper.className = 'piano-wrapper';

    const legend = document.createElement('div');
    legend.className = 'piano-legend';
    legend.innerHTML = `
      <span class="legend-item"><i class="swatch swatch-ext"></i> Extensión total</span>
      <span class="legend-item"><i class="swatch swatch-tess"></i> Tesitura cómoda</span>
      <span class="legend-item"><i class="swatch swatch-extreme"></i> Notas extremas</span>
      <span class="legend-item"><i class="swatch swatch-live"></i> Nota en vivo</span>
    `;

    const scroll = document.createElement('div');
    scroll.className = 'piano-scroll';

    const board = document.createElement('div');
    board.className = 'piano-board';
    board.style.setProperty('--white-count', String(totalWhites));

    let whiteIdx = 0;
    for (const key of this.keys) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.midi = String(key.midi);
      btn.title = `${key.noteName} (${key.latinName}) · ${key.frequencyHz.toFixed(1)} Hz`;
      btn.setAttribute('aria-label', `Tocar nota ${key.noteName} (${key.latinName})`);

      if (!key.isSharp) {
        btn.className = 'piano-key white';
        btn.style.left = `${(whiteIdx / totalWhites) * 100}%`;
        btn.style.width = `${100 / totalWhites}%`;
        const label = document.createElement('span');
        label.className = 'key-label';
        label.textContent = key.noteName.startsWith('C') ? key.noteName : '';
        btn.appendChild(label);
        whiteIdx += 1;
      } else {
        btn.className = 'piano-key black';
        const leftPct = ((whiteIdx - 0.32) / totalWhites) * 100;
        btn.style.left = `${leftPct}%`;
        btn.style.width = `${(0.64 / totalWhites) * 100}%`;
      }

      btn.addEventListener('click', () => {
        this.synth.playMidi(key.midi, { durationSec: 0.7, volume: 0.24 });
        btn.classList.add('pressed');
        window.setTimeout(() => btn.classList.remove('pressed'), 220);
      });

      this.keyElements.set(key.midi, btn);
      board.appendChild(btn);
    }

    scroll.appendChild(board);
    wrapper.appendChild(legend);
    wrapper.appendChild(scroll);

    this.container.innerHTML = '';
    this.container.appendChild(wrapper);
  }

  updateHighlights(options: PianoHighlightOptions): void {
    this.highlights = options;
    const {
      extensionMinMidi,
      extensionMaxMidi,
      tessituraMinMidi,
      tessituraMaxMidi,
      liveMidi,
    } = this.highlights;

    for (const key of this.keys) {
      const el = this.keyElements.get(key.midi);
      if (!el) continue;

      el.classList.remove('in-extension', 'in-tessitura', 'is-extreme', 'is-live');

      if (
        extensionMinMidi !== undefined &&
        extensionMaxMidi !== undefined &&
        key.midi >= extensionMinMidi &&
        key.midi <= extensionMaxMidi
      ) {
        el.classList.add('in-extension');
      }

      if (
        tessituraMinMidi !== undefined &&
        tessituraMaxMidi !== undefined &&
        key.midi >= tessituraMinMidi &&
        key.midi <= tessituraMaxMidi
      ) {
        el.classList.add('in-tessitura');
      }

      if (
        (extensionMinMidi !== undefined && key.midi === extensionMinMidi) ||
        (extensionMaxMidi !== undefined && key.midi === extensionMaxMidi)
      ) {
        el.classList.add('is-extreme');
      }

      if (liveMidi !== null && liveMidi !== undefined && key.midi === liveMidi) {
        el.classList.add('is-live');
      }
    }
  }

  updateLiveMidi(liveMidi: number | null): void {
    this.updateHighlights({ ...this.highlights, liveMidi });
  }
}
