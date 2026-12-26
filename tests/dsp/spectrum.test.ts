import { describe, expect, it } from 'vitest';
import { frequencyAxis, magnitudeToDb, rms } from '../../src/dsp/spectrum';
import { hannWindow, windowCoherentGain, applyWindow } from '../../src/dsp/window';
import { computeMagnitudeSpectrum } from '../../src/dsp/spectrum';
import { makeSine } from '../fixtures/synth';

describe('dB conversion and spectrum utilities', () => {
  it('converts magnitude to dB', () => {
    const db = magnitudeToDb(new Float32Array([1, 0.1, 0.01, 0]));
    expect(db[0]).toBeCloseTo(0, 5);
    expect(db[1]).toBeCloseTo(-20, 5);
    expect(db[2]).toBeCloseTo(-40, 5);
    expect(db[3]).toBeLessThan(-200);
  });

  it('computes RMS of a full-scale sine as A/sqrt(2)', () => {
    const sr = 48000;
    const sig = makeSine(1000, sr, sr, 0.6);
    expect(rms(sig)).toBeCloseTo(0.6 / Math.SQRT2, 2);
    expect(rms(new Float32Array(10))).toBe(0);
  });

  it('builds frequency axis with correct spacing', () => {
    const axis = frequencyAxis(8192, 48000);
    expect(axis.length).toBe(4097);
    expect(axis[0]).toBe(0);
    expect(axis[1]).toBeCloseTo(48000 / 8192, 5);
    expect(axis[axis.length - 1]).toBeCloseTo(24000, 3);
  });

  it('applyWindow multiplies sample-by-sample', () => {
    const input = new Float32Array([1, 2, 3, 4]);
    const w = new Float32Array([0, 0.5, 1, 0.5]);
    const out = applyWindow(input, w);
    expect(Array.from(out)).toEqual([0, 1, 3, 2]);
  });

  it('Hann-windowed dB spectrum shows peak and decaying sidelobes/noise floor', () => {
    const n = 8192;
    const sr = 48000;
    const freq = (1000 * n) / sr; // 170.67 not exact
    const exactBin = Math.round(freq);
    const exactFreq = (exactBin * sr) / n;
    const sine = makeSine(exactFreq, sr, n, 0.9);
    const w = hannWindow(n);
    const mag = computeMagnitudeSpectrum(sine, w, windowCoherentGain(w));
    const db = magnitudeToDb(mag);
    let peak = 0;
    for (let i = 0; i < db.length; i++) if (db[i] > db[peak]) peak = i;
    expect(peak).toBe(exactBin);
    expect(db[peak]).toBeCloseTo(20 * Math.log10(0.9), 1);
    expect(db[peak - 50]).toBeLessThan(-100);
  });
});

