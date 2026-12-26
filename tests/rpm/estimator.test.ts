import { describe, expect, it } from 'vitest';
import { DEFAULTS } from '../../src/config/defaults';
import type { FiringMode } from '../../src/config/engine-presets';
import { hannWindow, windowCoherentGain } from '../../src/dsp/window';
import { computeMagnitudeSpectrum, rms } from '../../src/dsp/spectrum';
import { estimateRpm, defaultEstimatorParams } from '../../src/rpm/estimator';
import { synthesizeEngine, synthesizeTwin180, lastFrame, gaussian, mulberry32 } from '../fixtures/synth';

const SR = 48000;
const N = 8192;
const w = hannWindow(N);
const gain = windowCoherentGain(w);

function estimateFromSignal(
  samples: Float32Array,
  cylinders = 2,
  fftSize = N,
  firingMode: FiringMode = 'even',
) {
  const frame = lastFrame(samples, fftSize);
  const win = fftSize === N ? w : hannWindow(fftSize);
  const g = fftSize === N ? gain : windowCoherentGain(win);
  const mag = computeMagnitudeSpectrum(frame, win, g);
  return estimateRpm(
    { mag, rms: rms(frame), df: SR / fftSize },
    defaultEstimatorParams({
      fftSize,
      sampleRate: SR,
      cylinders,
      firingMode,
      rpmMin: 800,
      rpmMax: 12000,
      config: DEFAULTS.estimator,
    }),
  );
}

describe('RPM estimator on 2018 Versys 650 (180°/540° uneven parallel-twin)', () => {
  for (const rpm of [1300, 3000, 5000, 8000]) {
    it(`estimates ${rpm} RPM with 180°/540° uneven firing + 80 Hz mic high-pass`, () => {
      const samples = synthesizeTwin180({
        rpm,
        sampleRate: SR,
        durationSec: 1.5,
        noiseStd: 0.02,
        seed: 2018 + rpm,
        highPassHz: 80,
      });
      const fftSize = rpm <= 1500 ? 16384 : 8192;
      const res = estimateFromSignal(samples, 2, fftSize, 'twin-180');
      expect(res.reason).toBe('ok');
      expect(res.valid).toBe(true);
      expect(Math.abs(res.rpm - rpm)).toBeLessThanOrEqual(150);
    });
  }
});

describe('RPM estimator on synthetic even-firing twin-cylinder engine signals', () => {
  for (const rpm of [1500, 3000, 5000, 8000]) {
    it(`estimates ${rpm} RPM within ±100 RPM (noise + decaying harmonics)`, () => {
      const fireHz = rpm / 60;
      const samples = synthesizeEngine({
        fireHz,
        sampleRate: SR,
        durationSec: 1.2,
        noiseStd: 0.08,
        seed: 100 + rpm,
      });
      const res = estimateFromSignal(samples);
      expect(res.reason).toBe('ok');
      expect(res.valid).toBe(true);
      expect(Math.abs(res.rpm - rpm)).toBeLessThanOrEqual(100);
      expect(res.confidence).toBeGreaterThan(0.25);
    });
  }

  it('works with 16384-point FFT at low RPM (idle ~1200 RPM)', () => {
    const rpm = 1200;
    const samples = synthesizeEngine({
      fireHz: rpm / 60,
      sampleRate: SR,
      durationSec: 1.5,
      noiseStd: 0.05,
      seed: 7,
    });
    const res = estimateFromSignal(samples, 2, 16384);
    expect(res.valid).toBe(true);
    expect(Math.abs(res.rpm - rpm)).toBeLessThanOrEqual(100);
  });

  it('handles 4-stroke single cylinder preset (C=1, f=RPM/120)', () => {
    const rpm = 4000;
    const samples = synthesizeEngine({
      fireHz: rpm / 120,
      sampleRate: SR,
      durationSec: 1.5,
      noiseStd: 0.06,
      seed: 42,
    });
    const res = estimateFromSignal(samples, 1);
    expect(res.valid).toBe(true);
    expect(Math.abs(res.rpm - rpm)).toBeLessThanOrEqual(100);
  });

  it('does not double RPM when 2nd harmonic dominates fundamental', () => {
    const rpm = 3000;
    const fireHz = rpm / 60;
    const samples = synthesizeEngine({
      fireHz,
      sampleRate: SR,
      durationSec: 1.2,
      noiseStd: 0.04,
      seed: 555,
      numHarmonics: 10,
      harmonicAmps: [0.35, 1.0, 0.3, 0.75, 0.25, 0.55, 0.2, 0.4, 0.15, 0.3],
    });
    const res = estimateFromSignal(samples);
    expect(res.valid).toBe(true);
    expect(Math.abs(res.rpm - rpm)).toBeLessThanOrEqual(100);
  });

  it('does not double RPM when fundamental is nearly missing but odd harmonics exist', () => {
    const rpm = 3000;
    const fireHz = rpm / 60;
    const samples = synthesizeEngine({
      fireHz,
      sampleRate: SR,
      durationSec: 1.2,
      noiseStd: 0.03,
      seed: 556,
      numHarmonics: 11,
      harmonicAmps: [0.03, 1.0, 0.55, 0.7, 0.45, 0.5, 0.3, 0.35, 0.2, 0.25, 0.15],
    });
    const res = estimateFromSignal(samples);
    expect(res.valid).toBe(true);
    expect(Math.abs(res.rpm - rpm)).toBeLessThanOrEqual(100);
  });

  it('does not report half RPM (subharmonic) when odd harmonics are missing', () => {
    const rpm = 3000;
    const fireHz = rpm / 60;
    const samples = synthesizeEngine({
      fireHz,
      sampleRate: SR,
      durationSec: 1.2,
      noiseStd: 0.03,
      seed: 557,
      numHarmonics: 10,
      harmonicAmps: [1.0, 0.8, 0.9, 0.6, 0.7, 0.5, 0.5, 0.4, 0.3, 0.25],
    });
    const res = estimateFromSignal(samples);
    expect(res.valid).toBe(true);
    expect(res.rpm).toBeGreaterThan(rpm * 0.85);
    expect(Math.abs(res.rpm - rpm)).toBeLessThanOrEqual(100);
  });

  it('ignores a strong unrelated interference tone', () => {
    const rpm = 5000;
    const samples = synthesizeEngine({
      fireHz: rpm / 60,
      sampleRate: SR,
      durationSec: 1.2,
      noiseStd: 0.05,
      seed: 77,
      interferenceHz: 137,
      interferenceAmp: 0.45,
    });
    const res = estimateFromSignal(samples);
    expect(res.valid).toBe(true);
    expect(Math.abs(res.rpm - rpm)).toBeLessThanOrEqual(100);
  });

  it('reports no lock / low confidence on noise-only input', () => {
    const rand = mulberry32(999);
    const noise = new Float32Array(SR);
    for (let i = 0; i < noise.length; i++) noise[i] = gaussian(rand) * 0.08;
    const res = estimateFromSignal(noise);
    expect(res.valid).toBe(false);
    expect(res.confidence).toBeLessThan(0.3);
  });

  it('reports silence reason on silent input', () => {
    const res = estimateFromSignal(new Float32Array(SR));
    expect(res.reason).toBe('silence');
    expect(res.valid).toBe(false);
    expect(res.rpm).toBe(0);
    expect(res.confidence).toBe(0);
  });
});
