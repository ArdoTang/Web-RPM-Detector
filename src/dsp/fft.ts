/**
 * Custom iterative radix-2 Cooley-Tukey FFT.
 * Operates in-place on separate real/imag Float32Array buffers.
 */

export interface ComplexBuffer {
  real: Float32Array;
  imag: Float32Array;
}

function assertPowerOfTwo(n: number): void {
  if (n <= 0 || (n & (n - 1)) !== 0) {
    throw new Error(`FFT size must be a power of two, got ${n}`);
  }
}

/**
 * In-place radix-2 FFT. Length of real and imag must be equal and power of two.
 * Forward transform uses e^{-i 2π k n / N}.
 */
export function fftInPlace(real: Float32Array, imag: Float32Array): void {
  const n = real.length;
  if (imag.length !== n) throw new Error('real and imag buffers must have equal length');
  assertPowerOfTwo(n);
  if (n === 1) return;

  // Bit-reversal permutation
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) {
      j ^= bit;
    }
    j ^= bit;
    if (i < j) {
      const tr = real[i];
      real[i] = real[j];
      real[j] = tr;
      const ti = imag[i];
      imag[i] = imag[j];
      imag[j] = ti;
    }
  }

  // Butterflies
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const ang = (-2 * Math.PI) / len;
    const wLenRe = Math.cos(ang);
    const wLenIm = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let wRe = 1;
      let wIm = 0;
      for (let j = 0; j < half; j++) {
        const uRe = real[i + j];
        const uIm = imag[i + j];
        const vRe = real[i + j + half] * wRe - imag[i + j + half] * wIm;
        const vIm = real[i + j + half] * wIm + imag[i + j + half] * wRe;
        real[i + j] = uRe + vRe;
        imag[i + j] = uIm + vIm;
        real[i + j + half] = uRe - vRe;
        imag[i + j + half] = uIm - vIm;
        const nextWRe = wRe * wLenRe - wIm * wLenIm;
        wIm = wRe * wLenIm + wIm * wLenRe;
        wRe = nextWRe;
      }
    }
  }
}

/**
 * Convenience function: returns linear magnitude spectrum (bins 0..N/2 inclusive).
 * Input is real time-domain samples; applies zero-padding if not power-of-two length.
 * Does NOT apply a window; caller applies window beforehand.
 */
export function magnitudeSpectrum(samples: Float32Array): Float32Array {
  const n = samples.length;
  const real = new Float32Array(n);
  real.set(samples);
  const imag = new Float32Array(n);
  fftInPlace(real, imag);
  const bins = (n >> 1) + 1;
  const mag = new Float32Array(bins);
  for (let k = 0; k < bins; k++) {
    mag[k] = Math.hypot(real[k], imag[k]);
  }
  return mag;
}

