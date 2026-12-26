import { DEFAULTS, type TrackerConfig } from '../config/defaults';

export interface TrackerInput {
  /** Uncalibrated RPM estimate for this frame; 0 if none. */
  rpm: number;
  /** Frame confidence 0..1. */
  confidence: number;
  valid: boolean;
  /** Timestamp in ms (performance.now() or synthetic in tests). */
  timestampMs: number;
}

export interface TrackerOutput {
  /** Tracked (smoothed) RPM; 0 when unlocked or no estimate. */
  rpm: number;
  /** Whether tracker currently holds lock. */
  locked: boolean;
  /** Confidence used for display (damped while unlocked / low confidence). */
  confidence: number;
}

interface Snapshot {
  rpm: number;
  confidence: number;
  valid: boolean;
  timestampMs: number;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export class RpmTracker {
  private readonly cfg: TrackerConfig;
  private readonly history: number[] = [];
  private readonly snapshots: Snapshot[] = [];
  private emaRpm = 0;
  private locked = false;
  private lockCount = 0;
  private unlockCount = 0;
  private outlierCount = 0;
  private outlierCandidateRpm = 0;
  private lastConfidence = 0;
  private lastTimestampMs = 0;

  constructor(config: TrackerConfig = DEFAULTS.tracker) {
    this.cfg = config;
  }

  reset(): void {
    this.history.length = 0;
    this.snapshots.length = 0;
    this.emaRpm = 0;
    this.locked = false;
    this.lockCount = 0;
    this.unlockCount = 0;
    this.outlierCount = 0;
    this.outlierCandidateRpm = 0;
    this.lastConfidence = 0;
    this.lastTimestampMs = 0;
  }

  /** Median of recent accepted raw RPM estimates (useful for debugging/tests). */
  get recentMedian(): number {
    return this.history.length > 0 ? median(this.history) : 0;
  }

  get isLocked(): boolean {
    return this.locked;
  }

  update(input: TrackerInput): TrackerOutput {
    const cfg = this.cfg;
    const dtMs = this.lastTimestampMs > 0 ? Math.max(1, input.timestampMs - this.lastTimestampMs) : 100;
    const dtSec = Math.min(0.5, dtMs / 1000);
    this.lastTimestampMs = input.timestampMs;

    const usable =
      input.valid &&
      input.confidence >= cfg.minFrameConfidence &&
      Number.isFinite(input.rpm) &&
      input.rpm > 0;

    if (!usable) {
      this.unlockCount++;
      this.outlierCount = 0;
      this.lastConfidence = input.confidence;
      if (this.locked && this.unlockCount >= cfg.unlockFrames) {
        this.locked = false;
        this.history.length = 0;
        this.emaRpm = 0;
        this.lockCount = 0;
      }
      return {
        rpm: this.locked ? this.emaRpm : 0,
        locked: this.locked,
        confidence: this.locked ? this.lastConfidence * 0.8 : Math.min(0.2, input.confidence * 0.5),
      };
    }

    this.unlockCount = 0;

    // Outlier rejection when locked: large jump in single frame.
    if (this.locked && this.emaRpm > 0) {
      const maxDelta = Math.max(
        cfg.outlierMinDeltaRpm,
        this.emaRpm * cfg.outlierDeltaRatio,
        cfg.maxAccelRpmPerSec * Math.max(dtSec, 0.05),
      );
      if (Math.abs(input.rpm - this.emaRpm) > maxDelta) {
        this.outlierCount++;
        // Track repeated consistent outliers: a genuine gear/throttle jump may persist.
        const consistent =
          this.outlierCount > 1 &&
          Math.abs(input.rpm - this.outlierCandidateRpm) <= Math.max(200, input.rpm * 0.1);
        if (!consistent) {
          this.outlierCandidateRpm = input.rpm;
          this.outlierCount = 1;
        }
        this.lastConfidence = input.confidence;
        if (this.outlierCount >= cfg.outlierConfirmFrames && consistent) {
          // Accept the new level: reset history and re-lock to candidate.
          this.history.length = 0;
          this.history.push(input.rpm);
          this.emaRpm = input.rpm;
          this.outlierCount = 0;
          this.lockCount = cfg.lockFrames;
          return { rpm: this.emaRpm, locked: true, confidence: input.confidence };
        }
        return {
          rpm: this.emaRpm,
          locked: true,
          confidence: this.lastConfidence * 0.85,
        };
      }
      this.outlierCount = 0;
    }

    // Push into median history.
    this.history.push(input.rpm);
    if (this.history.length > cfg.medianWindow) this.history.shift();
    const med = median(this.history);

    // Acceleration limiting: during acceleration allow faster response by limiting EMA jump.
    if (!this.locked) {
      this.emaRpm = med;
      this.lockCount++;
      this.lastConfidence = input.confidence;
      if (this.lockCount >= cfg.lockFrames && input.confidence >= cfg.lockDisplayThreshold) {
        this.locked = true;
      }
      return {
        rpm: this.locked ? this.emaRpm : 0,
        locked: this.locked,
        confidence: this.locked ? this.lastConfidence : Math.min(0.2, input.confidence * 0.5),
      };
    }

    const alpha = cfg.emaAlpha;
    let next = this.emaRpm + alpha * (med - this.emaRpm);
    const maxStep = cfg.maxAccelRpmPerSec * Math.max(dtSec, 0.02);
    if (next - this.emaRpm > maxStep) next = this.emaRpm + maxStep;
    if (this.emaRpm - next > maxStep) next = this.emaRpm - maxStep;
    this.emaRpm = next;
    // Smooth confidence a little and keep a floor while locked.
    this.lastConfidence = Math.max(this.locked ? 0.3 : 0, this.lastConfidence * 0.6 + input.confidence * 0.4);

    return { rpm: this.emaRpm, locked: true, confidence: this.lastConfidence };
  }
}
