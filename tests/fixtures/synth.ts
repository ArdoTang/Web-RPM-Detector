/**
 * Deterministic synthetic signal helpers for DSP / RPM tests.
 * Includes optional 180°/540° uneven twin firing and simple 1st-order high-pass mic roll-off.
 */

export interface EngineSynthOptions {
  /** Fire/cycle fundamental frequency in Hz. */
  fireHz: number;
  sampleRate: number;
  durationSec: number;
  numHarmonics?: number;
  /** Spectral tilt: amplitude of harmonic k is harmonicDecay^(k-1). */
  harmonicDecay?: number;
  /** Optional override: amplitude for each harmonic (1-based index). */
  harmonicAmps?: number[];
  noiseStd?: number;
  seed?: number;
  /** Add a narrowband sinusoidal interference (other mechanical noise). */
  interferenceHz?: number;
  interferenceAmp?: number;
  /** Optional 1st-order high-pass cutoff (Hz) to mimic smartphone mic low-frequency roll-off. */
  highPassHz?: number;
}

/** Simple deterministic PRNG (mulberry32) returning [0,1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Approximate Gaussian noise via sum of uniforms. */
export function gaussian(rand: () => number): number {
  return (rand() + rand() + rand() + rand() - 2) * 1.7320508;
}

function applyOnePoleHighPass(samples: Float32Array, sampleRate: number, cutoffHz: number): void {
  const rc = 1 / (2 * Math.PI * cutoffHz);
  const dt = 1 / sampleRate;
  const alpha = rc / (rc + dt);
  let prevX = samples[0] ?? 0;
  let prevY = 0;
  for (let i = 0; i < samples.length; i++) {
    const x = samples[i];
    const y = alpha * (prevY + x - prevX);
    prevX = x;
    prevY = y;
    samples[i] = y;
  }
}

export function synthesizeEngine(opts: EngineSynthOptions): Float32Array {
  const sr = opts.sampleRate;
  const n = Math.round(opts.durationSec * sr);
  const out = new Float32Array(n);
  const numHarmonics = opts.numHarmonics ?? 12;
  const decay = opts.harmonicDecay ?? 0.82;
  const rand = mulberry32(opts.seed ?? 12345);
  const phases: number[] = [];
  const amps: number[] = [];
  for (let k = 1; k <= numHarmonics; k++) {
    amps.push(opts.harmonicAmps?.[k - 1] ?? Math.pow(decay, k - 1) * (0.75 + 0.5 * rand()));
    phases.push(rand() * Math.PI * 2);
  }
  const noiseStd = opts.noiseStd ?? 0.05;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    let s = 0;
    for (let k = 1; k <= numHarmonics; k++) {
      const f = k * opts.fireHz;
      if (f >= sr / 2) break;
      s += amps[k - 1] * Math.sin(2 * Math.PI * f * t + phases[k - 1]);
    }
    if (opts.interferenceHz && opts.interferenceAmp) {
      s += opts.interferenceAmp * Math.sin(2 * Math.PI * opts.interferenceHz * t);
    }
    s += noiseStd * gaussian(rand);
    out[i] = s * 0.25;
  }
  if (opts.highPassHz && opts.highPassHz > 0) {
    applyOnePoleHighPass(out, sr, opts.highPassHz);
  }
  return out;
}

/**
 * Synthesize a 180° parallel-twin exhaust pulse train (180°/540° uneven firing).
 * Produces authentic 0.5x, 1.0x, 1.5x, 2.0x... crankshaft order harmonics.
 */
export function synthesizeTwin180(opts: {
  rpm: number;
  sampleRate: number;
  durationSec: number;
  noiseStd?: number;
  seed?: number;
  highPassHz?: number;
}): Float32Array {
  const sr = opts.sampleRate;
  const n = Math.round(opts.durationSec * sr);
  const out = new Float32Array(n);
  const cycleHz = opts.rpm / 120; // 720° cycle frequency (0.5x crankshaft order)
  const rand = mulberry32(opts.seed ?? 2018650);
  const noiseStd = opts.noiseStd ?? 0.03;

  // Two pulses per 720° cycle at phase 0 and phase 0.25 (180° / 540° split).
  const pulseWidth = 0.035;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const phase = (t * cycleHz) % 1;
    const d1 = Math.min(phase, 1 - phase);
    const d2 = Math.abs(phase - 0.25);
    const p1 = Math.exp(-0.5 * (d1 / pulseWidth) ** 2);
    const p2 = 0.92 * Math.exp(-0.5 * (d2 / pulseWidth) ** 2);
    out[i] = 0.35 * (p1 + p2 - 0.15) + noiseStd * gaussian(rand);
  }
  if (opts.highPassHz && opts.highPassHz > 0) {
    applyOnePoleHighPass(out, sr, opts.highPassHz);
  }
  return out;
}

export function makeSine(
  freqHz: number,
  sampleRate: number,
  length: number,
  amplitude = 1,
): Float32Array {
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    out[i] = amplitude * Math.sin((2 * Math.PI * freqHz * i) / sampleRate);
  }
  return out;
}

/** Take the most recent N samples from a longer buffer. */
export function lastFrame(samples: Float32Array, n: number, offsetFromEnd = 0): Float32Array {
  const end = samples.length - offsetFromEnd;
  const start = Math.max(0, end - n);
  const out = new Float32Array(n);
  out.set(samples.subarray(start, Math.min(samples.length, start + n)));
  return out;
}
