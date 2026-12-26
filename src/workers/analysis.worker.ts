/// <reference lib="webworker" />
import { DEFAULTS, type EstimatorConfig } from '../config/defaults';
import { hannWindow, windowCoherentGain } from '../dsp/window';
import { computeMagnitudeSpectrum, rms } from '../dsp/spectrum';
import { estimateRpm } from '../rpm/estimator';
import { RpmTracker } from '../rpm/tracker';
import type { MainToWorkerMessage, WorkerConfig, WorkerOutMessage } from './protocol';

const ctx = self as unknown as DedicatedWorkerGlobalScope;

let config: WorkerConfig | null = null;
let windowCache: { fftSize: number; window: Float32Array; gain: number } | null = null;
let estimatorConfig: EstimatorConfig = DEFAULTS.estimator;
const tracker = new RpmTracker(DEFAULTS.tracker);

function getWindow(fftSize: number): { window: Float32Array; gain: number } {
  if (!windowCache || windowCache.fftSize !== fftSize) {
    const window = hannWindow(fftSize);
    windowCache = { fftSize, window, gain: windowCoherentGain(window) };
  }
  return windowCache;
}

function handleMessage(msg: MainToWorkerMessage): void {
  if (msg.type === 'config') {
    const prev = config;
    config = msg.config;
    estimatorConfig = DEFAULTS.estimator;
    if (msg.resetTracker || !prev || prev.fftSize !== config.fftSize) {
      tracker.reset();
    }
    return;
  }
  if (msg.type === 'reset') {
    tracker.reset();
    return;
  }
  if (msg.type !== 'frame') return;
  if (!config) {
    ctx.postMessage({ type: 'error', message: 'Worker received frame before config' } satisfies WorkerOutMessage);
    return;
  }
  const start = performance.now();
  const cfg = config;
  const pcm = msg.pcm;
  const { window, gain } = getWindow(cfg.fftSize);
  // Ensure frame length matches configured FFT size.
  let frame = pcm;
  if (pcm.length !== cfg.fftSize) {
    frame = new Float32Array(cfg.fftSize);
    frame.set(pcm.subarray(0, Math.min(pcm.length, cfg.fftSize)));
  }
  const level = rms(frame);
  const mag = computeMagnitudeSpectrum(frame, window, gain);
  const df = cfg.sampleRate / cfg.fftSize;

  const estimate = estimateRpm(
    { mag, rms: level, df },
    {
      fftSize: cfg.fftSize,
      sampleRate: cfg.sampleRate,
      cylinders: cfg.cylinders,
      rpmMin: cfg.rpmMin,
      rpmMax: cfg.rpmMax,
      config: estimatorConfig,
    },
  );

  const tracked = tracker.update({
    rpm: estimate.rpm,
    confidence: estimate.confidence,
    valid: estimate.valid,
    timestampMs: msg.timestampMs,
  });

  const result: WorkerOutMessage = {
    type: 'result',
    mag,
    fftSize: cfg.fftSize,
    sampleRate: cfg.sampleRate,
    df,
    rms: level,
    estimate: {
      freqHz: estimate.freqHz,
      rpm: estimate.rpm,
      confidence: estimate.confidence,
      valid: estimate.valid,
      reason: estimate.reason,
      candidates: estimate.candidates,
    },
    tracked,
    timestampMs: msg.timestampMs,
    computeMs: performance.now() - start,
  };
  ctx.postMessage(result, [mag.buffer] as unknown as Transferable[]);
}

ctx.onmessage = (ev: MessageEvent<MainToWorkerMessage>) => {
  try {
    handleMessage(ev.data);
  } catch (err) {
    ctx.postMessage({
      type: 'error',
      message: err instanceof Error ? err.message : String(err),
    } satisfies WorkerOutMessage);
  }
};
