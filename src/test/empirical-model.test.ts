import { describe, it, expect } from 'vitest';
import {
  fitLogit, predictLogit, fitDecisionModel, predictDecision, walkForward, meetingInputs, ratesCover, policyLevel,
  ourRow, marketRow, disagreements, fittedOutlook, type MeetingRow,
} from '@/lib/empirical-model';
import { publishedIndex } from '@/lib/scoring-weights';
import { CENTRAL_BANK_MEETINGS, DECISION_HISTORY, POLICY_CALENDAR, policyRateOn } from '@/data/meeting-schedule';
import { currentPolicyRate, publishedIndex as backendIndex } from '../../supabase/functions/_shared/scoring-weights';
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
  const items = [
    { bank: 'FED', source: 'Fed Speech', title: 'Waller, Outlook', item_date: '2026-10-20', is_statistical: false, net_score: 0.4 },
    { bank: 'FED', source: 'Fed Speech', title: 'Barr, Outlook', item_date: '2026-10-29', is_statistical: false, net_score: -0.9 },   // after the day before
  ];

  it('reads the published index, the last move and the 6-month rate as known the day before', () => {
    const m = meetingInputs(items as never, 'FED', { date: '2026-10-28', bps: 0 }, rates);
    expect(m.lastMove).toBe(1);                                                    // Sep 2026 was a hike
    expect(m.headline).toBe(publishedIndex([items[0]] as never, 'FED', new Date('2026-10-27T23:59:59Z')).avg);
    expect(m.shortRate).toBeCloseTo(1 - policyLevel('FED', '2026-10-27'), 6);     // last print on or before the day before
    expect(ourRow(m).x).toEqual([1, m.headline, m.anchor]);
    expect(m.anchor).toBeGreaterThan(0);                                            // a hike in the 180 days before
    expect(marketRow(m).x).toEqual([m.shortRate]);
    expect(meetingInputs([], 'ECB', { date: '2025-03-06', bps: -25 }).lastMove).toBe(-1);   // Jan 2025 cut
  });

  it('runs without the market model when the rates do not cover the history', () => {
    expect(ratesCover(rates)).toBe(true);
    expect(ratesCover({ FED: series('2024-01-02', 4), ECB: rates.ECB })).toBe(false);
    expect(ratesCover(null)).toBe(false);
    expect(meetingInputs([], 'FED', { date: '2026-10-28', bps: 0 }, null).shortRate).toBeNull();
    const o = fittedOutlook([], null, '2026-11-30');
    expect(o.market).toBeNull();
    expect(o.disagreement).toBeNull();
    expect(o.ours.next.map(n => n.bank)).toEqual(['FED', 'ECB']);
  });
});

describe('disagreements', () => {
  const ev = (calls: [string, 'hike' | 'hold' | 'cut', 'hike' | 'hold' | 'cut'][]) => ({
    from: null, n: calls.length, moves: 0, movesCalled: 0, brier: null, brierHold: null, hitRate: null,
    rows: calls.map(([date, call, outcome]) => ({ bank: 'FED', date, outcome, brier: 0, hit: call === outcome,
      probs: { hike: call === 'hike' ? 0.8 : 0.1, hold: call === 'hold' ? 0.8 : 0.1, cut: call === 'cut' ? 0.8 : 0.1 } })),
  });
  it('counts the meetings where the most likely outcomes differ, and who was right', () => {
    const ours = ev([['2026-01-01', 'hold', 'hold'], ['2026-02-01', 'hold', 'hike'], ['2026-03-01', 'cut', 'cut']]);
    const market = ev([['2026-01-01', 'hold', 'hold'], ['2026-02-01', 'hike', 'hike'], ['2026-03-01', 'hold', 'cut']]);
    const d = disagreements(ours, market);
    expect(d.n).toBe(2);
    expect(d.oursRight).toBe(1);
    expect(d.marketRight).toBe(1);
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

describe('rate-action anchor', () => {
  it('is not in the published index (owner, Dec 2026): the headline is words and data, in the browser and the backend', () => {
    // a hike a month before, and no words or data: the headline stays 0 in both copies
    const now = new Date('2026-11-25T12:00:00Z');
    const items = [{ bank: 'FED', source: 'Fed Speech', item_date: '2026-11-20', title: 'Waller, Outlook', is_statistical: false, net_score: 0.2 }];
    for (const idx of [publishedIndex(items, 'FED', now), backendIndex(items, 'FED', now)]) {
      expect(idx.avg).toBe(idx.narrative);
      expect(idx.avg).toBe(0.2);
      expect('anchor' in idx).toBe(false);
    }
    expect(publishedIndex([], 'FED', now).avg).toBe(0);
  });
  it('keeps its 60-day half-life for the frozen edge models that read it', () => {
    expect(ANCHOR_PARAMS.half_life_days).toBe(60);
  });
});
