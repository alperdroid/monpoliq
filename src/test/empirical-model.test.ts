import { describe, it, expect } from 'vitest';
import {
  fitLogit, predictLogit, fitDecisionModel, predictDecision, walkForward, meetingFeatures, ratesCover, featuresUsed, policyLevel,
  rateActions, chooseHalfLife, inputsAt, ANCHOR_HALF_LIVES, PUBLISHED_HALF_LIFE, type MeetingRow,
} from '@/lib/empirical-model';
import { CENTRAL_BANK_MEETINGS, DECISION_HISTORY, POLICY_CALENDAR, policyRateOn } from '@/data/meeting-schedule';
import { currentPolicyRate, ANCHOR_PARAMS as BACKEND_ANCHOR } from '../../supabase/functions/_shared/scoring-weights';
import { ANCHOR_PARAMS } from '@/lib/scoring-weights';

describe('logistic fit', () => {
  it('learns a clear separation', () => {
    const X = [[-2], [-1.5], [-1], [-0.5], [0.5], [1], [1.5], [2]];
    const y = [0, 0, 0, 0, 1, 1, 1, 1];
    const m = fitLogit(X, y, 0.1);
    expect(predictLogit(m, [2])).toBeGreaterThan(0.8);
    expect(predictLogit(m, [-2])).toBeLessThan(0.2);
  });

  it('falls back to a smoothed base rate when there are no events', () => {
    const m = fitLogit([[0], [1], [2]], [0, 0, 0]);
    expect(predictLogit(m, [5])).toBeCloseTo(0.5 / 4, 6);
  });
});

describe('decision model', () => {
  // hikes when the signal is high, cuts when low, holds otherwise
  const tones = [-0.6, -0.5, -0.45, -0.1, 0, 0.05, 0.1, -0.05, 0.02, 0.5, 0.55, 0.6, 0.0, -0.02, 0.08, 0.03,
    0.52, -0.48, 0.01, -0.03, 0.58, 0.04, -0.55, 0.06];
  const rows: MeetingRow[] = tones.map((t, i) => ({
    bank: i % 2 ? 'FED' : 'ECB', date: `${2018 + Math.floor(i / 8)}-${String((i % 8) + 1).padStart(2, '0')}-15`,
    x: [t, 0, 0, 0], outcome: t > 0.4 ? 'hike' : t < -0.4 ? 'cut' : 'hold',
  }));

  it('probabilities sum to one and follow the input', () => {
    const m = fitDecisionModel(rows, 0.5);
    const hot = predictDecision(m, [0.6, 0, 0, 0]), cold = predictDecision(m, [-0.6, 0, 0, 0]);
    expect(hot.hike + hot.hold + hot.cut).toBeCloseTo(1, 3);
    expect(hot.hike).toBeGreaterThan(0.5);
    expect(cold.cut).toBeGreaterThan(0.5);
  });

  it('walk-forward judges meetings from 2019 on, once ten earlier ones exist, and beats no change when the signal is real', () => {
    const e = walkForward(rows, '2019-01-01', 0.5);
    expect(e.from).toBe('2019-03-15');   // the 11th meeting
    expect(e.n).toBe(14);
    expect(e.moves).toBe(e.rows.filter(r => r.outcome !== 'hold').length);
    expect(e.brier!).toBeLessThan(e.brierHold!);
  });

  it('walk-forward predicts each meeting from earlier meetings only', () => {
    const base = walkForward(rows, '2019-01-01', 0.5);
    // change the last meeting's outcome: every earlier call stays the same
    const changed = rows.map((r, i) => (i === rows.length - 1 ? { ...r, outcome: r.outcome === 'hold' ? 'hike' as const : 'hold' as const } : r));
    const after = walkForward(changed, '2019-01-01', 0.5);
    expect(after.rows.slice(0, -1).map(r => r.probs)).toEqual(base.rows.slice(0, -1).map(r => r.probs));
  });
});

describe('meeting inputs', () => {
  const series = (start: string, value: number) => [{ date: start, value }, { date: '2026-11-25', value: value + 0.5 }];
  const rates = { FED: series('2016-10-03', 1), ECB: series('2016-10-03', -0.5) };

  it('reads the 6-month rate against the policy rate the day before, and the last move from the calendar', () => {
    const x = meetingFeatures([], 'FED', { date: '2026-10-28', bps: 0 }, rates).x;
    expect(x).toHaveLength(5);
    expect(x[3]).toBe(1);                                                  // Sep 2026 was a hike
    // the last print on or before the day before (here the 2016 value) minus the target-range midpoint
    expect(x[4]).toBeCloseTo(1 - policyLevel('FED', '2026-10-27'), 6);
    expect(meetingFeatures([], 'ECB', { date: '2025-03-06', bps: -25 }, rates).x[3]).toBe(-1);   // Jan 2025 cut
  });

  it('runs without the market input when the rates do not cover the history', () => {
    expect(ratesCover(rates)).toBe(true);
    expect(ratesCover({ FED: series('2024-01-02', 4), ECB: rates.ECB })).toBe(false);
    expect(ratesCover(null)).toBe(false);
    expect(featuresUsed(null)).not.toContain('shortRate');
    expect(meetingFeatures([], 'FED', { date: '2026-10-28', bps: 0 }, null).x).toHaveLength(4);
  });
});

describe('decision history', () => {
  it('ends where the live calendar starts, with no meeting twice', () => {
    for (const bank of ['FED', 'ECB'] as const) {
      const lastHistory = DECISION_HISTORY.filter(m => m.bank === bank).at(-1)!.date;
      const firstLive = CENTRAL_BANK_MEETINGS.filter(m => m.bank === bank)[0].date;
      expect(lastHistory < firstLive).toBe(true);
    }
    expect(new Set(POLICY_CALENDAR.map(m => m.id)).size).toBe(POLICY_CALENDAR.length);
  });

  it('adds up to the policy rate the backend states', () => {
    const now = new Date();
    const today = now.toISOString().slice(0, 10);
    expect(currentPolicyRate('FED', now)).toBe(`${(policyRateOn('FED', today) - 0.25).toFixed(2)}–${policyRateOn('FED', today).toFixed(2)}%`);
    expect(currentPolicyRate('ECB', now)).toBe(`${policyRateOn('ECB', today).toFixed(2)}%`);
    // and the known levels on the way: Fed 5.25–5.50% after Jul 2023, ECB deposit rate 4% after Sep 2023
    expect(policyRateOn('FED', '2023-07-26')).toBe(5.5);
    expect(policyRateOn('ECB', '2023-09-14')).toBe(4);
    expect(policyRateOn('FED', '2020-03-15')).toBe(0.25);
  });
});

describe('rate-action half-life', () => {
  it('reads recent decisions with the anchor formula at any half-life', () => {
    // Fed hiked 25bp on 2026-09-16; 60 days later a 60-day half-life halves it, a 120-day one does not
    expect(rateActions('FED', '2026-11-15', 60)).toBeCloseTo(0.45 * 0.5, 2);
    expect(rateActions('FED', '2026-11-15', 120)).toBeCloseTo(0.45 * Math.pow(0.5, 0.5), 2);
    expect(rateActions('ECB', '2022-12-31', 60)).toBe(0.7);   // the 2022 hikes hit the clamp
  });

  it('picks the half-life whose input carries the signal, from the given meetings only', () => {
    const rows: MeetingRow[] = Array.from({ length: 40 }, (_, i) => {
      const signal = Math.sin(i * 1.7);
      return {
        bank: 'FED', date: `2020-${String((i % 12) + 1).padStart(2, '0')}-${String(1 + Math.floor(i / 12)).padStart(2, '0')}`,
        x: [0, 0, 0, 0], outcome: signal > 0.5 ? 'hike' : signal < -0.5 ? 'cut' : 'hold',
        // only the 90-day candidate follows the outcome (not the published 60, so a default cannot pass)
        anchors: Object.fromEntries(ANCHOR_HALF_LIVES.map(h => [h, h === 90 ? signal : Math.cos(i * 0.9 + h)])),
      };
    });
    expect(chooseHalfLife(rows)).toBe(90);
    expect(inputsAt(rows[0], 90)[1]).toBe(rows[0].anchors![90]);
    expect(chooseHalfLife(rows.map(({ anchors: _a, ...r }) => r))).toBe(PUBLISHED_HALF_LIFE);
  });
});

describe('published anchor', () => {
  it('is the same in the browser and the backend, with the 60-day half-life', () => {
    const { calendar: _c1, ...front } = ANCHOR_PARAMS;
    const { calendar: _c2, ...back } = BACKEND_ANCHOR;
    expect(front).toEqual(back);
    expect(ANCHOR_PARAMS.half_life_days).toBe(60);
  });
});
