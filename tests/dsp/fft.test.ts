import { describe, expect, it } from 'vitest';
import { fftInPlace, magnitudeSpectrum } from '../../src/dsp/fft';
import { hannWindow, windowCoherentGain } from '../../src/dsp/window';
import { computeMagnitudeSpectrum } from '../../src/dsp/spectrum';
import { makeSine } from '../fixtures/synth';

describe('Hann window', () => {
  it('has zero endpoints, unit center and symmetry', () => {
    const w = hannWindow(256);
    expect(w.length).toBe(256);
    expect(w[0]).toBeCloseTo(0, 6);
    expect(w[255]).toBeCloseTo(0, 6);
    for (let i = 0; i < 256; i++) {
      expect(w[i]).toBeCloseTo(w[255 - i], 5);
    }
    expect(w[128]).toBeGreaterThan(0.99);
    const gain = windowCoherentGain(w);
    expect(gain).toBeGreaterThan(0.49);
    expect(gain).toBeLessThan(0.51);
  });
});

describe('Radix-2 FFT', () => {
  it('rejects non-power-of-two sizes', () => {
    expect(() => fftInPlace(new Float32Array(12), new Float32Array(12))).toThrow();
  });

  it('simple DFT check against naive reference for N=8', () => {
    const n = 8;
    const real = new Float32Array([1, 2, 3, 4, 0, -1, 0.5, 0.25]);
    const orig = real.slice();
    const imag = new Float32Array(n);
    fftInPlace(real, imag);
    for (let k = 0; k < n; k++) {
      let re = 0;
      let im = 0;
      for (let t = 0; t < n; t++) {
        const ang = (-2 * Math.PI * k * t) / n;
        re += orig[t] * Math.cos(ang);
        im += orig[t] * Math.sin(ang);
      }
      expect(real[k]).toBeCloseTo(re, 3);
      expect(imag[k]).toBeCloseTo(im, 3);
    }
  });

  it('sine peak lands on correct bin with expected amplitude', () => {
    const n = 4096;
    const sr = 48000;
    const bin = 320;
    const freq = (bin * sr) / n; // 3750 Hz exactly on bin
    const amp = 0.8;
    const signal = makeSine(freq, sr, n, amp);
    const mag = magnitudeSpectrum(signal);
    let peak = 0;
    let peakBin = 0;
    for (let k = 0; k < mag.length; k++) {
      if (mag[k] > mag[peakBin]) {
        peak = mag[k];
        peakBin = k;
      }
    }
    expect(peakBin).toBe(bin);
    // Raw FFT magnitude at peak is A*N/2
    expect(peak).toBeCloseTo((amp * n) / 2, 0);
  });

  it('Cyclic shift does not break power-of-two transform', () => {
    const n = 1024;
    const sr = 48000;
    const bin = 100;
    const freq = (bin * sr) / n;
    const signal = makeSine(freq, sr, n, 1);
    const mag = magnitudeSpectrum(signal);
    expect(mag.length).toBe(n / 2 + 1);
    expect(mag[bin]).toBeGreaterThan(mag[bin - 1] * 10);
    expect(mag[bin]).toBeGreaterThan(mag[bin + 1] * 10);
  });
});

describe('Windowed calibrated magnitude spectrum', () => {
  it('recovers sine amplitude with Hann window and coherent gain', () => {
    const n = 8192;
    const sr = 48000;
    const bin = 512;
    const freq = (bin * sr) / n; // exact bin
    const amp = 0.5;
    const w = hannWindow(n);
    const gain = windowCoherentGain(w);
    const sig = makeSine(freq, sr, n, amp);
    const mag = computeMagnitudeSpectrum(sig, w, gain);
    expect(mag.length).toBe(n / 2 + 1);
    let peakBin = 0;
    for (let k = 1; k < mag.length; k++) if (mag[k] > mag[peakBin]) peakBin = k;
    expect(peakBin).toBe(bin);
    expect(mag[peakBin]).toBeCloseTo(amp, 2);
  });

  it('recovers amplitude without window using coherentGain=1', () => {
    const n = 2048;
    const sr = 48000;
    const bin = 64;
    const freq = (bin * sr) / n;
    const sig = makeSine(freq, sr, n, 0.25);
    const mag = computeMagnitudeSpectrum(sig, null, 1);
    expect(mag[bin]).toBeCloseTo(0.25, 3);
    expect(mag[bin - 1]).toBeLessThan(0.01);
  });
});

