/**
 * Hann window: w[n] = 0.5 * (1 - cos(2π n / (N - 1)))
 * Returns a new Float32Array of length N.
 */
export function hannWindow(n: number): Float32Array {
  const w = new Float32Array(n);
  if (n <= 1) {
    if (n === 1) w[0] = 1;
    return w;
  }
  const denom = n - 1;
  for (let i = 0; i < n; i++) {
    w[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / denom));
  }
  return w;
}

/**
 * Coherent gain of Hann window = mean(w) ≈ 0.5. Used to normalize amplitude.
 */
export function windowCoherentGain(window: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < window.length; i++) sum += window[i];
  return window.length > 0 ? sum / window.length : 1;
}

/** Apply window in-place or into out buffer. */
export function applyWindow(
  input: Float32Array,
  window: Float32Array,
  out?: Float32Array,
): Float32Array {
  const len = Math.min(input.length, window.length);
  const target = out && out.length >= len ? out : new Float32Array(len);
  for (let i = 0; i < len; i++) {
    target[i] = input[i] * window[i];
  }
  return target;
}

