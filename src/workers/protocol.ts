import type { FiringMode } from '../config/engine-presets';

export interface WorkerConfig {
  fftSize: number;
  sampleRate: number;
  cylinders: number;
  firingMode?: FiringMode;
  rpmMin: number;
  rpmMax: number;
}

export type MainToWorkerMessage =
  | { type: 'config'; config: WorkerConfig; resetTracker?: boolean }
  | { type: 'frame'; pcm: Float32Array; timestampMs: number }
  | { type: 'reset' };

export interface WorkerCandidate {
  freqHz: number;
  rpm: number;
  score: number;
  hits: number;
  harmonicsConsidered: number;
  meanSnr: number;
}

export interface WorkerResultMessage {
  type: 'result';
  /** Linear, unsmoothed magnitude spectrum bins 0..N/2 (transferred). */
  mag: Float32Array;
  fftSize: number;
  sampleRate: number;
  df: number;
  rms: number;
  estimate: {
    freqHz: number;
    rpm: number;
    confidence: number;
    valid: boolean;
    reason: string;
    candidates: WorkerCandidate[];
  };
  tracked: {
    rpm: number;
    locked: boolean;
    confidence: number;
  };
  timestampMs: number;
  computeMs: number;
}

export type WorkerErrorMessage = {
  type: 'error';
  message: string;
};

export type WorkerOutMessage = WorkerResultMessage | WorkerErrorMessage;
