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
 * Build a whitened spectrum: each bin divided by its local median floor computed over
 * a symmetric window of ±halfWidthHz while excluding the immediate center ±1 bin guard band
 * so a peak's own Hann main-lobe does not inflate its noise floor estimate.
 */
export function whitenSpectrum(
  mag: Float32Array,
  df: number,
  halfWidthHz: number,
): Float32Array {
  const n = mag.length;
  const out = new Float32Array(n);
  const halfBins = Math.max(3, Math.round(halfWidthHz / df));
  const scratch: number[] = [];
  for (let k = 0; k < n; k++) {
    const lo = Math.max(1, k - halfBins);
    const hi = Math.min(n - 1, k + halfBins);
    scratch.length = 0;
    for (let j = lo; j <= hi; j++) {
      if (Math.abs(j - k) <= 1 && hi - lo >= 4) continue;
      scratch.push(mag[j]);
    }
    if (scratch.length === 0) {
      out[k] = 1;
      continue;
    }
    scratch.sort((a, b) => a - b);
    const med = scratch[scratch.length >> 1] ?? 0;
    out[k] = mag[k] / (med + 1e-9);
  }
  return out;
}

/** Weight for harmonic number k (1-based). Slight boost for lower harmonics. */
export function harmonicWeight(k: number): number {
  return 1 / (1 + 0.05 * (k - 1));
}

/**
 * Compensation weight for typical smartphone microphone frequency response:
 * heavily attenuates rumble below ~80 Hz where built-in mics roll off, gives full
 * weight to the reliable 80–650 Hz band, and gently tapers above 650 Hz.
 */
export function frequencyBandWeight(freqHz: number): number {
  if (freqHz < 30) return 0.25;
  if (freqHz < 80) return 0.25 + 0.75 * ((freqHz - 30) / 50);
  if (freqHz <= 650) return 1.0;
  return Math.max(0.65, 1.0 - 0.35 * ((freqHz - 650) / 450));
}
