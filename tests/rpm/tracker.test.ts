import { describe, expect, it } from 'vitest';
import { DEFAULTS } from '../../src/config/defaults';
import { RpmTracker } from '../../src/rpm/tracker';

const cfg = DEFAULTS.tracker;

function feed(
  tracker: RpmTracker,
  values: Array<{ rpm: number; confidence?: number; valid?: boolean }>,
  intervalMs = 100,
) {
  let t = 1000;
  let last = tracker.update({ rpm: 0, confidence: 0, valid: false, timestampMs: t });
  for (const v of values) {
    t += intervalMs;
    last = tracker.update({
      rpm: v.rpm,
      confidence: v.confidence ?? 0.9,
      valid: v.valid ?? true,
      timestampMs: t,
    });
  }
  return last;
}

describe('RpmTracker', () => {
  it('locks after consecutive valid frames and smooths via median + EMA', () => {
    const tracker = new RpmTracker(cfg);
    const out = feed(tracker, [
      { rpm: 3000 },
      { rpm: 3100 },
      { rpm: 3000 },
      { rpm: 3050 },
      { rpm: 3000 },
    ]);
    expect(out.locked).toBe(true);
    // Smoothed output near median (~3020) and not jumping exactly to raw last value.
    expect(out.rpm).toBeGreaterThan(2950);
    expect(out.rpm).toBeLessThan(3100);
  });

  it('median rejects a single isolated spike within the window', () => {
    const tracker = new RpmTracker(cfg);
    // Lock at ~3000
    feed(tracker, [
      { rpm: 3000 },
      { rpm: 3000 },
      { rpm: 3000 },
      { rpm: 3000 },
    ]);
    // Feed raw values where one is a spike but within outlier threshold (so it enters median buffer)
    const t = 1200;
    const after = [
      { rpm: 3000, timestampMs: t },
      { rpm: 3700, timestampMs: t + 100 }, // spike
      { rpm: 3000, timestampMs: t + 200 },
      { rpm: 3000, timestampMs: t + 300 },
      { rpm: 3000, timestampMs: t + 400 },
    ];
    let out = tracker.update({ rpm: 0, confidence: 0, valid: false, timestampMs: 1150 });
    for (const s of after) {
      out = tracker.update({ rpm: s.rpm, confidence: 0.9, valid: true, timestampMs: s.timestampMs });
    }
    expect(out.locked).toBe(true);
    expect(Math.abs(out.rpm - 3000)).toBeLessThan(50);
  });

  it('rejects large outlier jumps while locked and keeps showing tracked value', () => {
    const tracker = new RpmTracker(cfg);
    feed(tracker, [
      { rpm: 3000 },
      { rpm: 3000 },
      { rpm: 3000 },
      { rpm: 3000 },
    ]);
    const out = feed(tracker, [{ rpm: 9000 }, { rpm: 9000 }], 100);
    expect(out.locked).toBe(true);
    expect(out.rpm).toBeCloseTo(3000, -1);
  });

  it('accepts a persistent new level after confirm frames (e.g. rev jump)', () => {
    const tracker = new RpmTracker(cfg);
    feed(tracker, [
      { rpm: 3000 },
      { rpm: 3000 },
      { rpm: 3000 },
    ]);
    const out = feed(
      tracker,
      [
        { rpm: 7000 },
        { rpm: 7000 },
        { rpm: 7000 },
        { rpm: 7000 },
      ],
      100,
    );
    expect(out.locked).toBe(true);
    expect(out.rpm).toBeGreaterThan(6500);
  });

  it('accelerates smoothly toward a valid gradual ramp (acceleration limit)', () => {
    const tracker = new RpmTracker(cfg);
    feed(tracker, [
      { rpm: 3000 },
      { rpm: 3000 },
      { rpm: 3000 },
    ]);
    const out = feed(
      tracker,
      [
        { rpm: 3100 },
        { rpm: 3200 },
        { rpm: 3300 },
      ],
      100,
    );
    expect(out.rpm).toBeGreaterThan(3000);
    expect(out.rpm).toBeLessThanOrEqual(3350);
  });

  it('unlocks and drops output after sustained low-confidence/invalid frames', () => {
    const tracker = new RpmTracker(cfg);
    const lockedOut = feed(tracker, [
      { rpm: 3000 },
      { rpm: 3000 },
      { rpm: 3000 },
      { rpm: 3000 },
    ]);
    expect(lockedOut.locked).toBe(true);
    const invalid = Array.from({ length: cfg.unlockFrames + 1 }, () => ({
      rpm: 0,
      confidence: 0,
      valid: false,
    }));
    const out = feed(tracker, invalid);
    expect(out.locked).toBe(false);
    expect(out.rpm).toBe(0);
    expect(out.confidence).toBeLessThan(0.25);
  });

  it('stays unlocked when frames are always low confidence', () => {
    const tracker = new RpmTracker(cfg);
    const out = feed(
      tracker,
      Array.from({ length: 10 }, () => ({ rpm: 3000, confidence: 0.1, valid: true })),
    );
    expect(out.locked).toBe(false);
    expect(out.rpm).toBe(0);
  });

  it('reset clears locked state', () => {
    const tracker = new RpmTracker(cfg);
    feed(tracker, [
      { rpm: 3000 },
      { rpm: 3000 },
      { rpm: 3000 },
    ]);
    tracker.reset();
    expect(tracker.isLocked).toBe(false);
    expect(tracker.recentMedian).toBe(0);
  });
});
