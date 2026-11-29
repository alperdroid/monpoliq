import { describe, it, expect } from 'vitest';
import { fitLogit, predictLogit, fitDecisionModel, predictDecision, leaveOneOut, type MeetingRow } from '@/lib/empirical-model';

describe('logistic fit', () => {
  it('learns a clear separation', () => {
    const X = [[-2], [-1.5], [-1], [-0.5], [0.5], [1], [1.5], [2]];
    const y = [0, 0, 0, 0, 1, 1, 1, 1];
    const m = fitLogit(X, y, 0.1);
    expect(predictLogit(m, [2])).toBeGreaterThan(0.8);
    expect(predictLogit(m, [-2])).toBeLessThan(0.2);
  });
});

describe('decision model', () => {
  // hikes when comms tone is high, cuts when low, holds otherwise
  const rows: MeetingRow[] = [];
  const tones = [-0.6, -0.5, -0.45, -0.1, 0, 0.05, 0.1, -0.05, 0.02, 0.5, 0.55, 0.6, 0.0, -0.02, 0.08, 0.03];
  tones.forEach((t, i) => rows.push({
    bank: i % 2 ? 'FED' : 'ECB', date: `2026-${String((i % 12) + 1).padStart(2, '0')}-1${i % 9}`,
    x: [t, 0, 0, 0], outcome: t > 0.4 ? 'hike' : t < -0.4 ? 'cut' : 'hold',
  }));
  it('probabilities sum to one and follow the feature', () => {
    const m = fitDecisionModel(rows, 0.5);
    const hot = predictDecision(m, [0.6, 0, 0, 0]), cold = predictDecision(m, [-0.6, 0, 0, 0]);
    expect(hot.hike + hot.hold + hot.cut).toBeCloseTo(1, 3);
    expect(hot.hike).toBeGreaterThan(cold.hike);
    expect(cold.cut).toBeGreaterThan(hot.cut);
  });
  it('leave-one-out beats no change when the signal is real', () => {
    const e = leaveOneOut(rows, 0.5);
    expect(e.n).toBe(16);
    expect(e.moves).toBe(6);
    expect(e.brier!).toBeLessThan(e.brierHold!);
  });
});
