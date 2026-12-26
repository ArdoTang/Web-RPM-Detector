// 將原本的第一行：
// import AnalysisWorker from './workers/analysis.worker?worker&inline';
// 改為標準 Worker 匯入（由 Vite 打包為獨立檔案並交給 PWA Service Worker 離線快取）：
import AnalysisWorker from './workers/analysis.worker?worker';
import { MicCapture, CaptureError } from './audio/capture';
import { DEFAULTS, type FftSize } from './config/defaults';
import { SpectrumCanvas } from './ui/spectrum-canvas';
import { RpmDisplay } from './ui/rpm-display';
import { Controls } from './ui/controls';
import type {
  MainToWorkerMessage,
  WorkerConfig,
  WorkerOutMessage,
  WorkerResultMessage,
} from './workers/protocol';

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing element #${id}`);
  return node as T;
}

const ui = {
  errorBanner: el<HTMLDivElement>('banner-error'),
  warnBanner: el<HTMLDivElement>('banner-warn'),
  micPill: el<HTMLSpanElement>('mic-state'),
  resolutionInfo: el<HTMLSpanElement>('resolution-info'),
  rpmRoot: el<HTMLElement>('rpm-display'),
  canvas: el<HTMLCanvasElement>('spectrum'),
  startBtn: el<HTMLButtonElement>('btn-start'),
};

function showError(message: string): void {
  ui.errorBanner.textContent = message;
  ui.errorBanner.hidden = false;
}
function clearError(): void {
  ui.errorBanner.hidden = true;
  ui.errorBanner.textContent = '';
}
let persistentWarn = '';
function showWarn(message: string): void {
  ui.warnBanner.textContent = message;
  ui.warnBanner.hidden = false;
}
function clearWarn(): void {
  if (persistentWarn) {
    ui.warnBanner.textContent = persistentWarn;
    ui.warnBanner.hidden = false;
  } else {
    ui.warnBanner.hidden = true;
    ui.warnBanner.textContent = '';
  }
}
function setMicPill(state: 'idle' | 'recording' | 'error', text: string): void {
  ui.micPill.dataset.state = state;
  ui.micPill.textContent = text;
}

let sampleRate = 48000;
let busy = false;
let capture: MicCapture | null = null;
let wakeLock: WakeLockSentinel | null = null;
let pendingFrames = 0;
let lastResult: WorkerResultMessage | null = null;
let lastErrorText = '';

const MAX_PENDING_FRAMES = 6;

const worker: Worker = new AnalysisWorker();
const canvas = new SpectrumCanvas(ui.canvas);
const rpmDisplay = new RpmDisplay(ui.rpmRoot);

function queueError(message: string): void {
  if (message === lastErrorText) return;
  lastErrorText = message;
  showError(`分析 Worker 錯誤：${message}`);
}

worker.onmessage = (ev: MessageEvent<WorkerOutMessage>) => {
  const msg = ev.data;
  if (msg.type === 'error') {
    pendingFrames = Math.max(0, pendingFrames - 1);
    queueError(msg.message);
    return;
  }
  pendingFrames = Math.max(0, pendingFrames - 1);
  if (msg.type === 'result') handleResult(msg);
};

worker.onerror = (ev) => {
  pendingFrames = 0;
  queueError(ev.message || '未知 Worker 錯誤');
};

function currentWorkerConfig(): WorkerConfig {
  return {
    fftSize: controls.state.fftSize,
    sampleRate,
    cylinders: controls.state.cylinders,
    firingMode: controls.state.firingMode,
    rpmMin: controls.state.rpmMin,
    rpmMax: controls.state.rpmMax,
  };
}

function postConfig(resetTracker: boolean): void {
  const message: MainToWorkerMessage = {
    type: 'config',
    config: currentWorkerConfig(),
    resetTracker,
  };
  worker.postMessage(message);
}

function calibratedRpm(rawRpm: number, locked: boolean): number {
  if (!locked || !Number.isFinite(rawRpm) || rawRpm <= 0) return 0;
  return rawRpm * controls.state.rpmScale + controls.state.rpmOffset;
}

function updateReadout(): void {
  if (!lastResult) {
    rpmDisplay.update({ rpm: 0, locked: false, confidence: 0 });
    return;
  }
  const { tracked, estimate } = lastResult;
  const calibrated = calibratedRpm(tracked.rpm, tracked.locked);
  rpmDisplay.update({ rpm: calibrated, locked: tracked.locked, confidence: tracked.confidence });
  const candidate = estimate.candidates[0];
  const parts = [
    `原始 ${tracked.locked ? tracked.rpm.toFixed(0) : '—'} RPM`,
    `校正後 ${tracked.locked ? calibrated.toFixed(0) : '—'} RPM`,
    `f0 ${estimate.freqHz > 0 ? estimate.freqHz.toFixed(1) : '—'} Hz`,
    `耗時 ${lastResult.computeMs.toFixed(1)} ms`,
  ];
  if (candidate) parts.push(`命中諧波 ${candidate.hits}/${candidate.harmonicsConsidered}`);
  rpmDisplay.setStatus(parts.join(' · '));
}

function updateResolutionInfo(): void {
  canvas.setConfig({ sampleRate, fftSize: controls.state.fftSize });
  ui.resolutionInfo.textContent = canvas.resolutionLabel;
}

function handleResult(msg: WorkerResultMessage): void {
  lastResult = msg;
  canvas.pushLinearMagnitude(msg.mag, msg.df);
  updateReadout();
  if (msg.fftSize !== controls.state.fftSize || msg.sampleRate !== sampleRate) return;
  updateResolutionInfo();
}

function describeCaptureError(err: unknown): string {
  if (err instanceof CaptureError) {
    switch (err.code) {
      case 'insecure-context':
      case 'unsupported':
      case 'permission-denied':
      case 'no-microphone':
      case 'mic-busy':
      case 'context-suspended':
      case 'worklet-failed':
        return err.message;
      default:
        return err.message;
    }
  }
  if (err instanceof Error) return `啟動失敗：${err.message}`;
  return `啟動失敗：${String(err)}`;
}

function onFrame(pcm: Float32Array): void {
  if (!capture?.running) return;
  if (pendingFrames >= MAX_PENDING_FRAMES) return; // drop frame under backpressure
  pendingFrames++;
  const message: MainToWorkerMessage = {
    type: 'frame',
    pcm,
    timestampMs: performance.now(),
  };
  worker.postMessage(message, [pcm.buffer]);
}

async function requestWakeLock(): Promise<void> {
  if (!capture?.running) return;
  const wl = (navigator as Navigator & { wakeLock?: WakeLock }).wakeLock;
  if (!wl || typeof wl.request !== 'function') {
    persistentWarn = '此瀏覽器不支援 Screen Wake Lock，請手動關閉自動鎖屏並保持頁面在前景。';
    showWarn(persistentWarn);
    return;
  }
  if (document.visibilityState !== 'visible') return;
  try {
    if (wakeLock) return;
    wakeLock = await wl.request('screen');
    wakeLock.addEventListener('release', () => {
      wakeLock = null;
    });
  } catch {
    persistentWarn = '無法啟用螢幕常亮（Wake Lock）；請手動避免螢幕休眠，並保持頁面在前景。';
    showWarn(persistentWarn);
  }
}

async function releaseWakeLock(): Promise<void> {
  if (wakeLock) {
    try {
      await wakeLock.release();
    } catch {
      /* ignore */
    }
    wakeLock = null;
  }
}

function stopCapture(message?: string): void {
  const cap = capture;
  capture = null;
  if (cap) cap.stop();
  pendingFrames = 0;
  lastResult = null;
  void releaseWakeLock();
  controls.setBusy(false);
  controls.setRunning(false);
  setMicPill('idle', '麥克風：未啟動');
  rpmDisplay.update({ rpm: 0, locked: false, confidence: 0 });
  rpmDisplay.setStatus('');
  canvas.clear();
  if (message) showError(message);
}

async function startCapture(): Promise<void> {
  if (busy) return;
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    showError('麥克風需要安全連線（HTTPS 或 localhost）且瀏覽器需支援 getUserMedia。請改用 https:// 開啟。');
    return;
  }
  busy = true;
  clearError();
  controls.setBusy(true, '啟動中…');
  setMicPill('idle', '麥克風：等待授權…');

  const cap = new MicCapture({
    onFrame,
    onEnded: () => {
      if (capture === cap) stopCapture('麥克風串流已中斷（裝置移除或權限被收回）。');
    },
  });
  capture = cap;
  try {
    const fftSize = controls.state.fftSize;
    const actualRate = await cap.start({
      fftSize,
      hopSize: Math.floor(fftSize / DEFAULTS.overlapDivisor),
    });
    sampleRate = actualRate;
    lastResult = null;
    pendingFrames = 0;
    worker.postMessage({ type: 'reset' } satisfies MainToWorkerMessage);
    postConfig(true);
    canvas.setConfig({ sampleRate, fftSize });
    canvas.clear();
    updateResolutionInfo();
    rpmDisplay.setStatus(`取樣率 ${(actualRate / 1000).toFixed(1)} kHz · 等待音訊…`);

    persistentWarn = '';
    clearWarn();
    setMicPill('recording', `麥克風：收音中 · ${(actualRate / 1000).toFixed(1)} kHz`);
    busy = false;
    controls.setBusy(false);
    controls.setRunning(true);
    void requestWakeLock();
  } catch (err) {
    busy = false;
    if (capture === cap) capture = null;
    cap.stop();
    controls.setBusy(false);
    controls.setRunning(false);
    setMicPill('error', '麥克風：無法啟動');
    rpmDisplay.update({ rpm: 0, locked: false, confidence: 0 });
    showError(describeCaptureError(err));
  }
}

function toggleStartStop(): void {
  if (busy) return;
  if (capture?.running) {
    stopCapture();
    clearError();
  } else {
    void startCapture();
  }
}

const controls = new Controls(
  {
    fftSize: DEFAULTS.fftSize,
    displayMaxHz: DEFAULTS.displayMaxHz,
    offset: DEFAULTS.rpmOffset,
    scale: DEFAULTS.rpmScale,
  },
  {
    onStartStop: toggleStartStop,
    onFftSizeChange(size: FftSize) {
      clearError();
      if (capture?.running) {
        capture.setFftSize(size, Math.floor(size / DEFAULTS.overlapDivisor));
        sampleRate = capture.sampleRate;
        canvas.setConfig({ fftSize: size, sampleRate });
        canvas.clear();
        lastResult = null;
        postConfig(true);
        rpmDisplay.update({ rpm: 0, locked: false, confidence: 0 });
        updateResolutionInfo();
      } else {
        canvas.setConfig({ fftSize: size });
        updateResolutionInfo();
      }
    },
    onDisplayMaxHzChange(hz) {
      canvas.setConfig({ maxHz: hz });
    },
    onEngineChange(preset, rpmMin, rpmMax) {
      controls.state.cylinders = preset.cylinders;
      controls.state.firingMode = preset.firingMode;
      controls.state.rpmMin = rpmMin;
      controls.state.rpmMax = rpmMax;
      controls.state.presetId = preset.id;
      lastResult = null;
      rpmDisplay.update({ rpm: 0, locked: false, confidence: 0 });
      postConfig(true);
    },
    onCalibrationChange(_offset, _scale) {
      updateReadout();
    },
    onRpmRangeChange(min, max) {
      controls.state.rpmMin = min;
      controls.state.rpmMax = max;
      postConfig(true);
    },
  },
);

canvas.setConfig({
  sampleRate,
  fftSize: controls.state.fftSize,
  maxHz: controls.state.displayMaxHz,
  minDb: DEFAULTS.spectrumMinDb,
  maxDb: DEFAULTS.spectrumMaxDb,
  smoothing: DEFAULTS.spectrumDisplaySmoothing,
});
canvas.start();
postConfig(true);
updateResolutionInfo();
rpmDisplay.update({ rpm: 0, locked: false, confidence: 0 });
rpmDisplay.setStatus('按「開始收音」並允許麥克風權限');

// Insecure-context / unsupported browser check on load.
if (!window.isSecureContext) {
  const isLocalFile = window.location.protocol === 'file:' || window.location.protocol === 'content:';
  showError(
    isLocalFile
      ? '瀏覽器安全政策禁止從本機檔案（file://）啟用麥克風。\n請透過 HTTPS 網址開啟並安裝為 PWA 離線應用程式，或使用本機 HTTP Server（localhost）開啟。'
      : '目前不是安全連線（HTTPS）。手機麥克風僅能在 HTTPS 或 localhost 下使用。',
  );
  ui.startBtn.disabled = true;
} else if (!navigator.mediaDevices?.getUserMedia) {
  showError('此瀏覽器不支援麥克風收音（getUserMedia）。請使用最新版 Chrome、Edge 或 Safari。');
  ui.startBtn.disabled = true;
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    showWarn('頁面已切到背景：手機瀏覽器會暫停麥克風收音與估算。請回到本頁面並保持前景。');
    if (capture?.running) {
      void releaseWakeLock();
    }
  } else {
    clearWarn();
    if (capture?.running) {
      void capture.resumeContext().catch(() => undefined);
      void requestWakeLock();
    }
  }
});

window.addEventListener('pagehide', () => {
  if (capture) stopCapture();
});
window.addEventListener('beforeunload', () => {
  if (capture) stopCapture();
});

