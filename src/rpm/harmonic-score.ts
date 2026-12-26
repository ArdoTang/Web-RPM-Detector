/**
 * Harmonic comb scoring helpers.
 * All frequencies in Hz; magnitudes from linear spectrum; bin width df = sampleRate / N.
 */

export interface SpectrumView {
  mag: Float32Array;
  df: number; // Hz per bin
  sampleRate: number;
}

/**
 * Interpolated magnitude at arbitrary frequency (linear interpolation between bins).
 */
export function magnitudeAt(mag: Float32Array, df: number, freqHz: number): number {
  if (freqHz <= 0) return mag[0] ?? 0;
  const pos = freqHz / df;
  const i0 = Math.floor(pos);
  if (i0 >= mag.length - 1) return mag[mag.length - 1] ?? 0;
  const frac = pos - i0;
  return mag[i0] * (1 - frac) + mag[i0 + 1] * frac;
}

/**
 * Build a whitened spectrum: each bin divided by its local median floor (computed over
 * a symmetric window of ±halfWidthHz). Small epsilon prevents division blowup.
 * Returned values are SNR-like ratios around 1 for noise.
 */
export function whitenSpectrum(
  mag: Float32Array,
  df: number,
  halfWidthHz: number,
): Float32Array {
  const n = mag.length;
  const out = new Float32Array(n);
  const halfBins = Math.max(2, Math.round(halfWidthHz / df));
  const scratch: number[] = [];
  for (let k = 0; k < n; k++) {
    const lo = Math.max(1, k - halfBins);
    const hi = Math.min(n - 1, k + halfBins);
    scratch.length = 0;
    for (let j = lo; j <= hi; j++) scratch.push(mag[j]);
    scratch.sort((a, b) => a - b);
    const med = scratch[scratch.length >> 1] ?? 0;
    out[k] = mag[k] / (med + 1e-9);
  }
  return out;
}

/** Weight for harmonic number k (1-based). Slight boost for lower harmonics. */
export function harmonicWeight(k: number): number {
  return 1 / (1 + 0.08 * (k - 1));
}
