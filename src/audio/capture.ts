import workletSource from './pcm-worklet.js?raw';

export type CaptureErrorCode =
  | 'insecure-context'
  | 'unsupported'
  | 'permission-denied'
  | 'no-microphone'
  | 'mic-busy'
  | 'context-suspended'
  | 'worklet-failed'
  | 'unknown';

export class CaptureError extends Error {
  readonly code: CaptureErrorCode;
  constructor(code: CaptureErrorCode, message: string, cause?: unknown) {
    super(message);
    this.name = 'CaptureError';
    this.code = code;
    if (cause !== undefined) (this as { cause?: unknown }).cause = cause;
  }
}

export interface CaptureStartOptions {
  fftSize: number;
  hopSize: number;
}

export interface CaptureCallbacks {
  onFrame: (pcm: Float32Array) => void;
  /** Called when the mic stream ends unexpectedly (device removed / permission revoked). */
  onEnded?: () => void;
}

const WORKLET_NAME = 'pcm-capture-processor';

function mapGetUserMediaError(err: unknown): CaptureError {
  const e = err as { name?: string; message?: string } | undefined;
  const name = e?.name ?? '';
  const message = e?.message || String(err);
  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
    case 'SecurityError':
      return new CaptureError(
        'permission-denied',
        '麥克風權限被拒絕。請在瀏覽器網址列的網站設定中允許麥克風後再試。',
        err,
      );
    case 'NotFoundError':
    case 'DevicesNotFoundError':
      return new CaptureError('no-microphone', '找不到可用的麥克風輸入裝置。', err);
    case 'NotReadableError':
    case 'TrackStartError':
      return new CaptureError('mic-busy', '麥克風目前被其他應用程式占用或無法讀取。', err);
    default:
      return new CaptureError('unknown', `無法啟動麥克風：${message}`, err);
  }
}

export class MicCapture {
  private callbacks: CaptureCallbacks;
  private audioContext: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private sink: GainNode | null = null;
  private workletBlobUrl: string | null = null;
  private fftSize: number;
  private hopSize: number;
  private active = false;
  private starting = false;

  constructor(callbacks: CaptureCallbacks) {
    this.callbacks = callbacks;
    this.fftSize = 8192;
    this.hopSize = 2048;
  }

  get running(): boolean {
    return this.active;
  }

  get sampleRate(): number {
    return this.audioContext?.sampleRate ?? 0;
  }

  async start(options: CaptureStartOptions): Promise<number> {
    if (this.active || this.starting) {
      return this.sampleRate;
    }
    this.starting = true;
    this.fftSize = options.fftSize;
    this.hopSize = options.hopSize;

    if (typeof window !== 'undefined' && !window.isSecureContext) {
      this.starting = false;
      throw new CaptureError(
        'insecure-context',
        '麥克風需要安全連線（HTTPS 或 localhost）。請改用 https:// 開啟本頁面。',
      );
    }
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      this.starting = false;
      throw new CaptureError('unsupported', '此瀏覽器不支援麥克風收音（getUserMedia）。');
    }
    const AudioCtor: typeof AudioContext | undefined =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) {
      this.starting = false;
      throw new CaptureError('unsupported', '此瀏覽器不支援 Web Audio API。');
    }

    const audioConstraints: MediaTrackConstraints = {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      channelCount: { ideal: 1 },
    };

    try {
      try {
        this.stream = await navigator.mediaDevices.getUserMedia({
          audio: audioConstraints,
          video: false,
        });
      } catch (err) {
        // Some devices reject strict constraints with OverconstrainedError; retry with plain audio.
        if ((err as { name?: string })?.name === 'OverconstrainedError') {
          this.stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        } else {
          throw err;
        }
      }

      this.audioContext = new AudioCtor({ latencyHint: 'interactive' });
      if (this.audioContext.state === 'suspended') {
        try {
          await this.audioContext.resume();
        } catch {
          throw new CaptureError('context-suspended', 'AudioContext 無法恢復（請再點一次開始）。');
        }
      }

      if (!this.audioContext.audioWorklet) {
        throw new CaptureError('worklet-failed', '此瀏覽器不支援 AudioWorklet。');
      }

      this.workletBlobUrl = URL.createObjectURL(
        new Blob([workletSource], { type: 'application/javascript' }),
      );
      try {
        await this.audioContext.audioWorklet.addModule(this.workletBlobUrl);
      } catch (err) {
        throw new CaptureError('worklet-failed', 'AudioWorklet 模組載入失敗。', err);
      }

      this.source = this.audioContext.createMediaStreamSource(this.stream);
      this.workletNode = new AudioWorkletNode(this.audioContext, WORKLET_NAME, {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [1],
        channelCount: 1,
        channelCountMode: 'explicit',
        processorOptions: { fftSize: this.fftSize, hopSize: this.hopSize },
      });
      this.sink = this.audioContext.createGain();
      this.sink.gain.value = 0; // silent sink keeps the worklet node pulled without feedback

      const sr = this.audioContext.sampleRate;
      this.workletNode.port.onmessage = (ev: MessageEvent) => {
        const data = ev.data as { type?: string; pcm?: Float32Array } | undefined;
        if (data && data.type === 'frame' && data.pcm instanceof Float32Array) {
          this.callbacks.onFrame(data.pcm);
        }
      };

      this.source.connect(this.workletNode);
      this.workletNode.connect(this.sink);
      this.sink.connect(this.audioContext.destination);

      const stream = this.stream;
      stream.getAudioTracks().forEach((track) => {
        track.onended = () => {
          if (this.active && this.callbacks.onEnded) this.callbacks.onEnded();
        };
      });
      this.audioContext.onstatechange = () => {
        if (this.active && this.audioContext && this.audioContext.state === 'suspended') {
          void this.audioContext.resume().catch(() => undefined);
        }
      };

      this.active = true;
      this.starting = false;
      return sr;
    } catch (err) {
      this.starting = false;
      this.cleanup();
      if (err instanceof CaptureError) throw err;
      throw mapGetUserMediaError(err);
    }
  }

  /** Change worklet framing while running. */
  setFftSize(fftSize: number, hopSize: number): void {
    this.fftSize = fftSize;
    this.hopSize = hopSize;
    this.workletNode?.port.postMessage({ type: 'config', fftSize, hopSize });
  }

  async resumeContext(): Promise<void> {
    if (this.audioContext && this.audioContext.state === 'suspended') {
      await this.audioContext.resume();
    }
  }

  stop(): void {
    this.active = false;
    this.cleanup();
  }

  private cleanup(): void {
    try {
      this.workletNode?.port.close();
    } catch {
      /* ignore */
    }
    try {
      this.workletNode?.disconnect();
      this.source?.disconnect();
      this.sink?.disconnect();
    } catch {
      /* ignore */
    }
    this.workletNode = null;
    this.source = null;
    this.sink = null;
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.onended = null;
        track.stop();
      }
      this.stream = null;
    }
    if (this.audioContext) {
      this.audioContext.onstatechange = null;
      void this.audioContext.close().catch(() => undefined);
      this.audioContext = null;
    }
    if (this.workletBlobUrl) {
      URL.revokeObjectURL(this.workletBlobUrl);
      this.workletBlobUrl = null;
    }
  }
}

