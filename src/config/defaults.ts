export type FftSize = 8192 | 16384;
export type DisplayMaxHz = 500 | 1000;

export const FFT_SIZE_OPTIONS: readonly FftSize[] = [8192, 16384] as const;
export const DISPLAY_MAX_HZ_OPTIONS: readonly DisplayMaxHz[] = [500, 1000] as const;

export interface EstimatorConfig {
  readonly maxHarmonics: number;
  readonly maxHarmonicHz: number;
  readonly coarseStepHz: number;
  readonly snrThreshold: number;
  readonly minHarmonicHits: number;
  readonly silenceRmsThreshold: number;
  readonly localFloorHalfWidthHz: number;
}

export interface TrackerConfig {
  readonly medianWindow: number;
  readonly emaAlpha: number;
  readonly maxAccelRpmPerSec: number;
  readonly minFrameConfidence: number;
  readonly lockDisplayThreshold: number;
  readonly lockFrames: number;
  readonly unlockFrames: number;
  readonly outlierDeltaRatio: number;
  readonly outlierMinDeltaRpm: number;
  readonly outlierConfirmFrames: number;
}

export const DEFAULTS = {
  presetId: 'versys-650',
  fftSize: 8192 as FftSize,
  overlapDivisor: 4, // hop = N / 4 => 75% overlap
  displayMaxHz: 500 as DisplayMaxHz,
  rpmOffset: 0,
  rpmScale: 1.0,
  spectrumMinDb: -95,
  spectrumMaxDb: -5,
  spectrumDisplaySmoothing: 0.35,
  estimator: {
    // 16 harmonics covers up to 8.0x crankshaft order for twin-180 (f_cycle = RPM/120),
    // ensuring strong harmonic support even when smartphone mics attenuate < 80 Hz.
    maxHarmonics: 16,
    maxHarmonicHz: 1100,
    coarseStepHz: 0.5,
    snrThreshold: 2.2,
    minHarmonicHits: 2,
    silenceRmsThreshold: 1e-4,
    // Widened from 18 Hz so Hann main-lobes and adjacent low-RPM harmonics don't raise median floor.
    localFloorHalfWidthHz: 42,
  } satisfies EstimatorConfig,
  tracker: {
    medianWindow: 7,
    emaAlpha: 0.3,
    maxAccelRpmPerSec: 6500,
    minFrameConfidence: 0.25,
    lockDisplayThreshold: 0.32,
    lockFrames: 4,
    unlockFrames: 6,
    outlierDeltaRatio: 0.28,
    outlierMinDeltaRpm: 350,
    outlierConfirmFrames: 5,
  } satisfies TrackerConfig,
} as const;
