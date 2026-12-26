import { fftInPlace } from './fft';

export const EPSILON = 1e-12;

/**
 * Compute one-sided linear magnitude spectrum from real samples using a supplied window.
 * Amplitude is calibrated: a pure sine of amplitude A at an exact bin yields peak ≈ A.
 * coherentGain = mean(window) (≈0.5 for Hann). Pass 1 for rectangular.
 */
export function computeMagnitudeSpectrum(
  samples: Float32Array,
  window: Float32Array | null,
  coherentGain = 1,
): Float32Array {
  const n = samples.length;
  const real = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    real[i] = window ? samples[i] * window[i] : samples[i];
  }
  const imag = new Float32Array(n);
  fftInPlace(real, imag);

  const bins = (n >> 1) + 1;
  const scale = 2 / (n * Math.max(coherentGain, EPSILON));
  const mag = new Float32Array(bins);
  for (let k = 0; k < bins; k++) {
    const m = Math.hypot(real[k], imag[k]);
    mag[k] = k === 0 || k === bins - 1 ? m * (scale / 2) : m * scale;
  }
  return mag;
}

/** Convert linear magnitude to dB: 20*log10(m + eps). */
export function magnitudeToDb(mag: Float32Array, out?: Float32Array): Float32Array {
  const target = out && out.length === mag.length ? out : new Float32Array(mag.length);
  for (let i = 0; i < mag.length; i++) {
    target[i] = 20 * Math.log10(mag[i] + EPSILON);
  }
  return target;
}

/** Root-mean-square of a PCM frame. */
export function rms(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
  return Math.sqrt(sum / samples.length);
}

/** Frequency axis in Hz for bins 0..N/2. */
export function frequencyAxis(n: number, sampleRate: number): Float32Array {
  const bins = (n >> 1) + 1;
  const axis = new Float32Array(bins);
  const df = sampleRate / n;
  for (let k = 0; k < bins; k++) axis[k] = k * df;
  return axis;
}

