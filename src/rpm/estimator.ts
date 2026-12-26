import { DEFAULTS, type EstimatorConfig } from '../config/defaults';
import { fireFrequencyToRpm, rpmToFireFrequency } from '../config/engine-presets';
import { magnitudeAt, harmonicWeight, whitenSpectrum } from './harmonic-score';

export interface EstimatorParams {
  fftSize: number;
  sampleRate: number;
  cylinders: number;
  rpmMin: number;
  rpmMax: number;
  config: EstimatorConfig;
}

export interface SpectrumInput {
  /** Unsmoothed linear magnitude spectrum (bins 0..N/2). */
  mag: Float32Array;
  /** Frame RMS of raw PCM; used for silence detection. */
  rms: number;
  /** Hz per bin = sampleRate / N. */
  df: number;
}

export interface CandidateScore {
  freqHz: number;
  rpm: number;
  /** Comb score on whitened spectrum (harmonic snr-weighted sum). */
  score: number;
  /** Fraction/weighted count of harmonics exceeding SNR threshold. */
  hits: number;
  /** Number of harmonics considered within range. */
  harmonicsConsidered: number;
  /** Mean SNR of hit harmonics. */
  meanSnr: number;
}

export interface EstimateResult {
  /** Estimated fire frequency in Hz (sub-bin refined). 0 when none. */
  freqHz: number;
  /** Estimated RPM before user offset/scale calibration. 0 when none. */
  rpm: number;
  /** Confidence 0..1. */
  confidence: number;
  /** True if confident enough to consider a valid estimate. */
  valid: boolean;
  candidates: CandidateScore[];
  reason: 'ok' | 'silence' | 'no-candidate';
}

interface ScoreEval {
  freqHz: number;
  score: number;
  hits: number;
  considered: number;
  meanSnr: number;
  oddHits: number;
  evenHits: number;
}

function scoreFrequency(
  f0: number,
  white: Float32Array,
  df: number,
  params: EstimatorParams,
): ScoreEval {
  const { config } = params;
  let score = 0;
  let hits = 0;
  let considered = 0;
  let snrSum = 0;
  let oddHits = 0;
  let evenHits = 0;
  for (let k = 1; k <= config.maxHarmonics; k++) {
    const f = k * f0;
    if (f > config.maxHarmonicHz || f >= params.sampleRate / 2 - df) break;
    considered++;
    const s = magnitudeAt(white, df, f);
    // Map SNR ratio into a bounded contribution: values below threshold contribute softly.
    const w = harmonicWeight(k);
    const contrib = Math.max(0, Math.min(s - 1, 12)) * w;
    score += contrib;
    if (s >= config.snrThreshold) {
      hits++;
      snrSum += s;
      if (k % 2 === 1) oddHits++;
      else evenHits++;
    }
  }
  const meanSnr = hits > 0 ? snrSum / hits : 0;
  // Normalize by expected harmonic count so longer combs don't dominate trivially.
  const norm = Math.max(1, Math.min(considered, 8));
  const harmonicScore = score / norm;
  return { freqHz: f0, score: harmonicScore, hits, considered, meanSnr, oddHits, evenHits };
}

/**
 * Octave discrimination: compare f0, 2*f0 and f0/2 using harmonic coverage.
 * True fundamental has energy on odd AND even harmonics; 2*f0 misses odd harmonics of f0;
 * f0/2 has gaps at 0.5x, 1.5x... So penalize candidates whose odd/even coverage is lopsided
 * or whose energy is mostly a subset of a stronger lower-frequency comb.
 */
function adjustForOctaves(
  evalResult: ScoreEval,
  f0: number,
  white: Float32Array,
  df: number,
  params: EstimatorParams,
  minF0: number,
  maxF0: number,
): number {
  let score = evalResult.score;
  // Penalize candidates whose energy is dominated by even harmonics only (likely 2*f0 of real f0).
  if (evalResult.hits >= 1) {
    const oddRatio = evalResult.oddHits / Math.max(1, evalResult.oddHits + evalResult.evenHits);
    if (evalResult.oddHits === 0 && evalResult.evenHits >= 1) {
      // No fundamental/odd energy at all: strongly penalize (it's probably an octave up).
      score *= 0.35;
    } else if (oddRatio < 0.34 && evalResult.evenHits > evalResult.oddHits) {
      score *= 0.7;
    }
  }
  // If f0/2 is in range and has strong coverage of the 0.5x, 1.5x positions (which are odd harmonics of f0/2),
  // prefer the lower fundamental.
  const half = f0 / 2;
  if (half >= minF0) {
    const reach = Math.min(evalResult.considered * 2, params.config.maxHarmonics);
    let oddHalfSnr = 0;
    let oddHalfHits = 0;
    let checked = 0;
    for (let m = 1; m <= reach; m += 2) {
      const f = m * half;
      if (f > params.config.maxHarmonicHz || f >= params.sampleRate / 2 - df) break;
      checked++;
      const s = magnitudeAt(white, df, f);
      if (s >= params.config.snrThreshold) {
        oddHalfHits++;
        oddHalfSnr += Math.min(s - 1, 12);
      }
    }
    if (checked >= 2 && oddHalfHits >= 2 && oddHalfSnr / checked > 0.5) {
      // Subharmonic has solid odd-harmonic support: penalize upper octave.
      score *= 0.55;
    }
  }
  // Compare against 2*f0 if in range: if 2*f0 has clearly richer odd/even coverage (more hits),
  // penalize f0 a bit (f0 may be a subharmonic artifact).
  const dbl = f0 * 2;
  if (dbl <= maxF0) {
    const e2 = scoreFrequency(dbl, white, df, params);
    if (e2.hits > evalResult.hits + 1 && e2.score > evalResult.score * 1.15) {
      score *= 0.6;
    }
  }
  return score;
}

function refineSubBin(
  f0: number,
  white: Float32Array,
  df: number,
  params: EstimatorParams,
): number {
  // Weighted centroid refinement across a small set of strong harmonics using their
  // 3-bin local centroids mapped back to fundamental frequency.
  let num = 0;
  let den = 0;
  for (let k = 1; k <= params.config.maxHarmonics; k++) {
    const fk = k * f0;
    if (fk > params.config.maxHarmonicHz || fk >= params.sampleRate / 2 - df) break;
    const s = magnitudeAt(white, df, fk);
    if (s < params.config.snrThreshold) continue;
    // Search local peak near expected position within ±1 bin; parabolic interpolation.
    const center = Math.round(fk / df);
    let bestBin = center;
    let bestVal = -1;
    for (let b = Math.max(1, center - 1); b <= Math.min(white.length - 2, center + 1); b++) {
      if (white[b] > bestVal) {
        bestVal = white[b];
        bestBin = b;
      }
    }
    const y0 = Math.log(white[bestBin - 1] + 1e-9);
    const y1 = Math.log(white[bestBin] + 1e-9);
    const y2 = Math.log(white[bestBin + 1] + 1e-9);
    const denom = y0 - 2 * y1 + y2;
    let offset = 0;
    if (Math.abs(denom) > 1e-9) {
      offset = (0.5 * (y0 - y2)) / denom;
      if (offset > 0.5) offset = 0.5;
      if (offset < -0.5) offset = -0.5;
    }
    const fPeak = (bestBin + offset) * df;
    const w = Math.min(s - 1, 10) * harmonicWeight(k);
    num += (fPeak / k) * w;
    den += w;
  }
  if (den <= 0) return f0;
  const refined = num / den;
  // Limit correction to ±0.75 bin around coarse candidate.
  const maxDelta = 0.75 * df;
  if (Math.abs(refined - f0) > maxDelta) {
    return f0 + Math.sign(refined - f0) * maxDelta;
  }
  return refined;
}

export function estimateRpm(
  input: SpectrumInput,
  params: EstimatorParams,
): EstimateResult {
  const { mag, rms, df } = input;
  const cfg = params.config;
  if (rms < cfg.silenceRmsThreshold) {
    return { freqHz: 0, rpm: 0, confidence: 0, valid: false, candidates: [], reason: 'silence' };
  }

  const minF0 = rpmToFireFrequency(params.rpmMin, params.cylinders);
  const maxF0 = rpmToFireFrequency(params.rpmMax, params.cylinders);
  const white = whitenSpectrum(mag, df, cfg.localFloorHalfWidthHz);

  // Coarse grid search: include linear grid plus a log grid for low frequencies where
  // df is a large fraction of f0 (e.g., twin idle f0 ~ 20 Hz, df ~ 5.86 Hz).
  const gridSet = new Set<number>();
  for (let f = minF0; f <= maxF0 + 1e-9; f += cfg.coarseStepHz) {
    gridSet.add(Number(f.toFixed(3)));
  }
  const logSteps = 180;
  for (let i = 0; i <= logSteps; i++) {
    const f = minF0 * Math.pow(maxF0 / minF0, i / logSteps);
    gridSet.add(Number(f.toFixed(3)));
  }
  // Also test half-bin-spaced positions near likely low fundamental region to improve low-RPM.
  for (let k = 1; k <= 40; k++) {
    const f = k * df * 0.25;
    if (f >= minF0 && f <= maxF0) gridSet.add(Number(f.toFixed(3)));
  }
  const grid = Array.from(gridSet).sort((a, b) => a - b);

  const evaluated: Array<ScoreEval & { adjusted: number }> = [];
  for (const f0 of grid) {
    if (f0 < minF0 || f0 > maxF0) continue;
    const e = scoreFrequency(f0, white, df, params);
    const adjusted = adjustForOctaves(e, f0, white, df, params, minF0, maxF0);
    evaluated.push({ ...e, adjusted });
  }
  evaluated.sort((a, b) => b.adjusted - a.adjusted);

  if (evaluated.length === 0) {
    return { freqHz: 0, rpm: 0, confidence: 0, valid: false, candidates: [], reason: 'no-candidate' };
  }

  // Deduplicate close peaks (within 0.5 bin or 3% frequency) to avoid neighboring grid points dominating.
  const picked: Array<ScoreEval & { adjusted: number }> = [];
  for (const e of evaluated) {
    if (picked.length >= 5) break;
    if (e.hits < cfg.minHarmonicHits) continue;
    const tooClose = picked.some(
      (p) => Math.abs(p.freqHz - e.freqHz) < Math.max(df * 0.5, e.freqHz * 0.04),
    );
    if (!tooClose) picked.push(e);
  }
  if (picked.length === 0) {
    // Fallback: allow single-hit if score still meaningfully high (helps high RPM where comb spans fewer bins)
    const top = evaluated[0];
    if (top && top.hits >= 1 && top.meanSnr >= cfg.snrThreshold * 1.5) {
      picked.push(top);
    } else {
      return { freqHz: 0, rpm: 0, confidence: 0, valid: false, candidates: [], reason: 'no-candidate' };
    }
  }

  const best = picked[0];
  const refinedF0 = refineSubBin(best.freqHz, white, df, params);
  const refinedEval = scoreFrequency(refinedF0, white, df, params);
  const finalScore = adjustForOctaves(refinedEval, refinedF0, white, df, params, minF0, maxF0);
  const finalEval = finalScore > 0 ? { ...refinedEval, score: finalScore } : refinedEval;

  // Confidence components:
  // 1) harmonic SNR of hit harmonics (saturating)
  const snrPart = Math.min(1, Math.max(0, (finalEval.meanSnr - 1) / 6));
  // 2) harmonic hit coverage
  const coverage = Math.min(1, finalEval.hits / Math.max(3, Math.min(finalEval.considered, 6)));
  // 3) comb score strength
  const scorePart = Math.min(1, finalEval.score / 4);
  // 4) separation from runner-up
  const second = picked[1];
  const sep = second && second.adjusted > 0 ? Math.min(1, (best.adjusted - second.adjusted) / Math.max(0.001, best.adjusted)) : 1;
  // Penalize if hit count below minHarmonicHits
  const hitPenalty = finalEval.hits < cfg.minHarmonicHits ? 0.5 : 1;
  const confidence = Math.max(
    0,
    Math.min(1, (0.4 * snrPart + 0.3 * coverage + 0.2 * scorePart + 0.1 * sep) * hitPenalty),
  );

  // Valid if confidence above lock threshold and hits enough
  const valid = confidence >= 0.25 && finalEval.hits >= 1;

  const candidates: CandidateScore[] = picked.map((e) => ({
    freqHz: e.freqHz,
    rpm: fireFrequencyToRpm(e.freqHz, params.cylinders),
    score: e.adjusted,
    hits: e.hits,
    harmonicsConsidered: e.considered,
    meanSnr: e.meanSnr,
  }));

  return {
    freqHz: refinedF0,
    rpm: fireFrequencyToRpm(refinedF0, params.cylinders),
    confidence,
    valid,
    candidates,
    reason: 'ok',
  };
}

export function defaultEstimatorParams(partial: Partial<EstimatorParams> & {
  fftSize: number;
  sampleRate: number;
  cylinders: number;
}): EstimatorParams {
  return {
    rpmMin: 800,
    rpmMax: 12000,
    config: DEFAULTS.estimator,
    ...partial,
  };
}
