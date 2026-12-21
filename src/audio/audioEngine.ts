import { analyzeAudioFrame, DEFAULT_MIN_CLARITY, DEFAULT_NOISE_GATE_DBFS, PitchFrame, TemporalMedianFilter } from '../dsp/signalAnalysis';

export type MicStatus = 'idle' | 'starting' | 'listening' | 'error';

export interface MicErrorInfo {
  code: 'NotAllowedError' | 'NotFoundError' | 'InsecureContext' | 'Unsupported' | 'Unknown';
  message: string;
}

export interface AudioEngineCallbacks {
  onFrame: (frame: PitchFrame) => void;
  onStatusChange: (status: MicStatus, error?: MicErrorInfo) => void;
}

const WORKLET_CODE = `
class PitchRingProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const opts = (options && options.processorOptions) || {};
    this.frameSize = opts.frameSize || 4096;
    this.hopSize = opts.hopSize || 1024;
    this.ring = new Float32Array(this.frameSize);
    this.writeIdx = 0;
    this.samplesSinceEmit = 0;
    this.filled = false;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || input.length === 0) return true;
    const channel = input[0];
    if (!channel) return true;

    for (let i = 0; i < channel.length; i += 1) {
      this.ring[this.writeIdx] = channel[i];
      this.writeIdx += 1;
      if (this.writeIdx >= this.frameSize) {
        this.writeIdx = 0;
        this.filled = true;
      }
      this.samplesSinceEmit += 1;

      if (this.filled && this.samplesSinceEmit >= this.hopSize) {
        this.samplesSinceEmit = 0;
        const ordered = new Float32Array(this.frameSize);
        const tailLen = this.frameSize - this.writeIdx;
        ordered.set(this.ring.subarray(this.writeIdx), 0);
        ordered.set(this.ring.subarray(0, this.writeIdx), tailLen);
        this.port.postMessage(ordered, [ordered.buffer]);
      }
    }
    return true;
  }
}
registerProcessor('pitch-ring-processor', PitchRingProcessor);
`;

/**
 * Local microphone audio capture engine powered by Web Audio API.
 * Prioritizes AudioWorklet (4096-sample ring buffer, 1024-sample hop) and
 * cleanly falls back to AnalyserNode when AudioWorklet is unavailable.
 */
export class MicrophoneAudioEngine {
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private analyserNode: AnalyserNode | null = null;
  private sinkGain: GainNode | null = null;
  private rafId: number | null = null;
  private status: MicStatus = 'idle';
  private medianFilter = new TemporalMedianFilter(5);
  private noiseGateDbFs = DEFAULT_NOISE_GATE_DBFS;
  private minClarity = DEFAULT_MIN_CLARITY;
  private callbacks: AudioEngineCallbacks;
  private readonly frameSize = 4096;

  constructor(callbacks: AudioEngineCallbacks) {
    this.callbacks = callbacks;
  }

  getStatus(): MicStatus {
    return this.status;
  }

  getSampleRate(): number {
    return this.ctx?.sampleRate ?? 48000;
  }

  getNoiseGateDbFs(): number {
    return this.noiseGateDbFs;
  }

  setNoiseGateDbFs(dbFs: number): void {
    this.noiseGateDbFs = Math.max(-80, Math.min(-15, dbFs));
  }

  setMinClarity(clarity: number): void {
    this.minClarity = Math.max(0.5, Math.min(0.98, clarity));
  }

  private setStatus(status: MicStatus, error?: MicErrorInfo): void {
    this.status = status;
    this.callbacks.onStatusChange(status, error);
  }

  private mapGetUserMediaError(err: unknown): MicErrorInfo {
    const name = err instanceof DOMException ? err.name : '';
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      return {
        code: 'NotAllowedError',
        message: 'Permiso de micrófono denegado. Habilita el micrófono en la configuración del navegador.',
      };
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      return {
        code: 'NotFoundError',
        message: 'No se detectó ningún micrófono conectado. Puedes usar archivos de audio o el simulador vocal.',
      };
    }
    return {
      code: 'Unknown',
      message: err instanceof Error ? err.message : 'No fue posible iniciar el micrófono.',
    };
  }

  private async requestMicStream(): Promise<MediaStream> {
    const rawConstraints: MediaTrackConstraints = {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    };

    try {
      return await navigator.mediaDevices.getUserMedia({ audio: rawConstraints });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'OverconstrainedError') {
        return await navigator.mediaDevices.getUserMedia({ audio: true });
      }
      throw err;
    }
  }

  async start(): Promise<boolean> {
    if (this.status === 'listening' || this.status === 'starting') {
      return true;
    }

    const isLocalhost =
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1' ||
      window.location.hostname === '[::1]';

    if (!window.isSecureContext && !isLocalhost) {
      this.setStatus('error', {
        code: 'InsecureContext',
        message: 'El acceso al micrófono requiere HTTPS o localhost.',
      });
      return false;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.setStatus('error', {
        code: 'Unsupported',
        message: 'Este navegador no soporta navigator.mediaDevices.getUserMedia.',
      });
      return false;
    }

    this.setStatus('starting');
    this.medianFilter.reset();

    try {
      this.stream = await this.requestMicStream();
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      if (this.ctx.state === 'suspended') {
        await this.ctx.resume();
      }

      this.sourceNode = this.ctx.createMediaStreamSource(this.stream);
      // Zero-gain sink keeps graph active without monitoring mic output to speakers
      this.sinkGain = this.ctx.createGain();
      this.sinkGain.gain.value = 0;

      const attachedWorklet = await this.tryAttachWorklet();
      if (!attachedWorklet) {
        this.attachAnalyserFallback();
      }

      this.setStatus('listening');
      return true;
    } catch (err) {
      this.cleanupResources();
      this.setStatus('error', this.mapGetUserMediaError(err));
      return false;
    }
  }

  private async tryAttachWorklet(): Promise<boolean> {
    if (!this.ctx || !this.sourceNode || !this.sinkGain || !this.ctx.audioWorklet) {
      return false;
    }
    let blobUrl: string | null = null;
    try {
      const blob = new Blob([WORKLET_CODE], { type: 'application/javascript' });
      blobUrl = URL.createObjectURL(blob);
      await this.ctx.audioWorklet.addModule(blobUrl);

      this.workletNode = new AudioWorkletNode(this.ctx, 'pitch-ring-processor', {
        processorOptions: { frameSize: this.frameSize, hopSize: 1024 },
      });

      this.workletNode.port.onmessage = (event: MessageEvent<Float32Array>) => {
        if (this.status !== 'listening' || !this.ctx) return;
        const frameBuffer = event.data;
        const frame = analyzeAudioFrame(
          frameBuffer,
          {
            sampleRate: this.ctx.sampleRate,
            noiseGateDbFs: this.noiseGateDbFs,
            minClarity: this.minClarity,
          },
          this.medianFilter,
          performance.now()
        );
        this.callbacks.onFrame(frame);
      };

      this.sourceNode.connect(this.workletNode);
      this.workletNode.connect(this.sinkGain);
      this.sinkGain.connect(this.ctx.destination);
      return true;
    } catch {
      return false;
    } finally {
      if (blobUrl) {
        URL.revokeObjectURL(blobUrl);
      }
    }
  }

  private attachAnalyserFallback(): void {
    if (!this.ctx || !this.sourceNode || !this.sinkGain) return;
    this.analyserNode = this.ctx.createAnalyser();
    this.analyserNode.fftSize = this.frameSize;
    this.sourceNode.connect(this.analyserNode);
    this.analyserNode.connect(this.sinkGain);
    this.sinkGain.connect(this.ctx.destination);

    const buffer = new Float32Array(this.frameSize);
    const poll = () => {
      if (this.status !== 'listening' || !this.analyserNode || !this.ctx) return;
      this.analyserNode.getFloatTimeDomainData(buffer);
      const frame = analyzeAudioFrame(
        buffer,
        {
          sampleRate: this.ctx.sampleRate,
          noiseGateDbFs: this.noiseGateDbFs,
          minClarity: this.minClarity,
        },
        this.medianFilter,
        performance.now()
      );
      this.callbacks.onFrame(frame);
      this.rafId = window.requestAnimationFrame(poll);
    };
    this.rafId = window.requestAnimationFrame(poll);
  }

  stop(): void {
    this.cleanupResources();
    if (this.status !== 'idle') {
      this.setStatus('idle');
    }
  }

  private cleanupResources(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.workletNode) {
      this.workletNode.port.onmessage = null;
      this.workletNode.disconnect();
      this.workletNode = null;
    }
    if (this.analyserNode) {
      this.analyserNode.disconnect();
      this.analyserNode = null;
    }
    if (this.sourceNode) {
      this.sourceNode.disconnect();
      this.sourceNode = null;
    }
    if (this.sinkGain) {
      this.sinkGain.disconnect();
      this.sinkGain = null;
    }
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
    if (this.ctx && this.ctx.state !== 'closed') {
      void this.ctx.close();
      this.ctx = null;
    }
    this.medianFilter.reset();
  }
}
