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
    maxHarmonics: 12,
    maxHarmonicHz: 1100,
    coarseStepHz: 0.5,
    snrThreshold: 2.2,
    minHarmonicHits: 2,
    silenceRmsThreshold: 1e-4,
    localFloorHalfWidthHz: 18,
  } satisfies EstimatorConfig,
  tracker: {
    medianWindow: 5,
    emaAlpha: 0.35,
    maxAccelRpmPerSec: 6500,
    minFrameConfidence: 0.25,
    lockDisplayThreshold: 0.32,
    lockFrames: 2,
    unlockFrames: 5,
    outlierDeltaRatio: 0.28,
    outlierMinDeltaRpm: 350,
    outlierConfirmFrames: 3,
  } satisfies TrackerConfig,
} as const;
