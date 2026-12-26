import { EPSILON } from '../dsp/spectrum';

export interface SpectrumCanvasConfig {
  sampleRate: number;
  fftSize: number;
  maxHz: number;
  minDb: number;
  maxDb: number;
  /** 0 = no display smoothing, 0.9 = heavy smoothing. Independent from RPM estimator. */
  smoothing: number;
}

const SURFACE: Record<string, string> = {};

function cssVar(name: string, fallback: string): string {
  if (typeof getComputedStyle !== 'function') return fallback;
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

function getColor(key: string, fallback: string): string {
  if (!SURFACE[key]) SURFACE[key] = cssVar(key, fallback);
  return SURFACE[key];
}

export class SpectrumCanvas {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private cfg: SpectrumCanvasConfig = {
    sampleRate: 48000,
    fftSize: 8192,
    maxHz: 500,
    minDb: -95,
    maxDb: -5,
    smoothing: 0.35,
  };
  private df = 48000 / 8192;
  private smoothedDb: Float32Array = new Float32Array(0);
  private hasData = false;
  private rafId = 0;
  private running = false;
  private lastDrawMs = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    this.ctx = ctx;
  }

  setConfig(patch: Partial<SpectrumCanvasConfig>): void {
    const prev = this.cfg;
    this.cfg = { ...prev, ...patch };
    if (
      this.cfg.sampleRate !== prev.sampleRate ||
      this.cfg.fftSize !== prev.fftSize
    ) {
      this.df = this.cfg.sampleRate / this.cfg.fftSize;
      this.smoothedDb = new Float32Array(this.cfg.fftSize / 2 + 1);
      this.hasData = false;
    }
    if (!this.running) this.draw();
  }

  /** Feed an unsmoothed linear magnitude spectrum (bins 0..N/2). */
  pushLinearMagnitude(mag: Float32Array, df: number): void {
    this.df = df;
    const bins = mag.length;
    if (this.smoothedDb.length !== bins) {
      this.smoothedDb = new Float32Array(bins);
      this.hasData = false;
    }
    const a = this.cfg.smoothing <= 0 ? 1 : 1 - Math.min(0.95, this.cfg.smoothing);
    const target = this.smoothedDb;
    const minDb = this.cfg.minDb - 10;
    if (!this.hasData) {
      for (let k = 0; k < bins; k++) {
        target[k] = Math.max(minDb, 20 * Math.log10(mag[k] + EPSILON));
      }
      this.hasData = true;
    } else {
      for (let k = 0; k < bins; k++) {
        const db = Math.max(minDb, 20 * Math.log10(mag[k] + EPSILON));
        target[k] = target[k] + (db - target[k]) * a;
      }
    }
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    const tick = (now: number) => {
      if (!this.running) return;
      if (now - this.lastDrawMs >= 30) {
        this.lastDrawMs = now;
        this.draw();
      }
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  stop(): void {
    this.running = false;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = 0;
  }

  clear(): void {
    this.hasData = false;
    if (this.smoothedDb.length > 0) this.smoothedDb.fill(this.cfg.minDb - 10);
    this.draw();
  }

  get resolutionLabel(): string {
    const df = this.cfg.sampleRate / this.cfg.fftSize;
    const frameMs = (this.cfg.fftSize / this.cfg.sampleRate) * 1000;
    return `取樣率 ${(this.cfg.sampleRate / 1000).toFixed(1)} kHz · Δf ${df.toFixed(2)} Hz/bin · 窗長 ${frameMs.toFixed(0)} ms`;
  }

  private resize(): { w: number; h: number; dpr: number } {
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    const pw = Math.round(w * dpr);
    const ph = Math.round(h * dpr);
    if (this.canvas.width !== pw || this.canvas.height !== ph) {
      this.canvas.width = pw;
      this.canvas.height = ph;
    }
    return { w, h, dpr };
  }

  private draw(): void {
    const { w, h, dpr } = this.resize();
    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const bg = getColor('--bg-canvas', '#070b14');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const padL = 34;
    const padR = 8;
    const padT = 8;
    const padB = 22;
    const plotW = Math.max(1, w - padL - padR);
    const plotH = Math.max(1, h - padT - padB);
    const { maxHz, minDb, maxDb } = this.cfg;

    const grid = getColor('--grid', 'rgba(148,163,184,0.18)');
    const text = getColor('--text-muted', '#94a3b8');
    ctx.font = '10px system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 1;

    // Horizontal dB grid lines
    const dbStep = maxDb - minDb > 80 ? 20 : 10;
    ctx.strokeStyle = grid;
    ctx.fillStyle = text;
    ctx.textAlign = 'right';
    for (let db = minDb; db <= maxDb + 1e-6; db += dbStep) {
      const y = padT + plotH * (1 - (db - minDb) / (maxDb - minDb));
      ctx.beginPath();
      ctx.moveTo(padL, y + 0.5);
      ctx.lineTo(padL + plotW, y + 0.5);
      ctx.stroke();
      ctx.fillText(`${db}`, padL - 5, y);
    }

    // Vertical frequency grid lines
    const hzStep = maxHz <= 500 ? 50 : 100;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let hz = 0; hz <= maxHz; hz += hzStep) {
      const x = padL + plotW * (hz / maxHz);
      ctx.beginPath();
      ctx.moveTo(x + 0.5, padT);
      ctx.lineTo(x + 0.5, padT + plotH);
      ctx.stroke();
      ctx.fillText(hz === maxHz ? `${hz} Hz` : `${hz}`, x, padT + plotH + 5);
    }

    if (!this.hasData || this.smoothedDb.length < 2) {
      ctx.fillStyle = text;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '13px system-ui, sans-serif';
      ctx.fillText('尚未收到音訊 — 按「開始收音」', padL + plotW / 2, padT + plotH / 2);
      return;
    }

    const bins = this.smoothedDb.length;
    const spec = this.smoothedDb;
    const maxBin = Math.min(bins - 1, maxHz / this.df);
    const yForDb = (db: number) =>
      padT + plotH * (1 - Math.max(0, Math.min(1, (db - minDb) / (maxDb - minDb))));

    ctx.save();
    ctx.beginPath();
    ctx.rect(padL, padT, plotW, plotH);
    ctx.clip();

    // Filled area under spectrum (peak per pixel column)
    const columns = Math.max(2, Math.floor(plotW));
    ctx.beginPath();
    ctx.moveTo(padL, padT + plotH);
    for (let col = 0; col <= columns; col++) {
      const binStart = Math.floor((col / columns) * maxBin);
      const binEnd = Math.min(bins - 1, Math.max(binStart + 1, Math.floor(((col + 1) / columns) * maxBin)));
      let peak = -Infinity;
      for (let b = binStart; b <= binEnd; b++) {
        if (spec[b] > peak) peak = spec[b];
      }
      const x = padL + (col / columns) * plotW;
      const y = yForDb(peak);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(padL + plotW, padT + plotH);
    ctx.closePath();

    const gradTop = getColor('--spec-top', 'rgba(56,189,248,0.42)');
    const gradBot = getColor('--spec-bottom', 'rgba(56,189,248,0.02)');
    const grad = ctx.createLinearGradient(0, padT, 0, padT + plotH);
    grad.addColorStop(0, gradTop);
    grad.addColorStop(1, gradBot);
    ctx.fillStyle = grad;
    ctx.fill();

    // Line
    ctx.beginPath();
    for (let col = 0; col <= columns; col++) {
      const binStart = Math.floor((col / columns) * maxBin);
      const binEnd = Math.min(bins - 1, Math.max(binStart + 1, Math.floor(((col + 1) / columns) * maxBin)));
      let peak = -Infinity;
      for (let b = binStart; b <= binEnd; b++) {
        if (spec[b] > peak) peak = spec[b];
      }
      const x = padL + (col / columns) * plotW;
      const y = yForDb(peak);
      if (col === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = getColor('--accent', '#38bdf8');
    ctx.lineWidth = 1.4;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();

    // Peak marker (strongest bin within displayed range)
    let peakBin = 1;
    for (let b = 1; b <= Math.floor(maxBin); b++) if (spec[b] > spec[peakBin]) peakBin = b;
    const peakHz = peakBin * this.df;
    const label = `峰值 ${peakHz.toFixed(0)} Hz (${spec[peakBin].toFixed(0)} dB)`;
    ctx.fillStyle = text;
    ctx.font = '10px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.fillText(label, padL + plotW - 4, padT + 3);
  }
}

