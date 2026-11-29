import { describe, it, expect } from 'vitest';
import {
  fedBlackoutStart, ecbQuietStart, tonePricingGap, swingVoterMap, lastWordBeforeBlackout, lastWordHitRate,
  reactionElasticity, leadLag, votersOf, correlation, addDays, type Item, type IndexPoint,
} from '@/lib/edge-signals';

const item = (bank: 'FED' | 'ECB', date: string, title: string, score: number, extra: Partial<Item> = {}): Item => ({
  bank, item_date: date, title, net_score: score, is_statistical: false, source: 'Speech', ...extra,
} as Item);

describe('blackout windows', () => {
  it('Fed: second Saturday before the first meeting day', () => {
    expect(fedBlackoutStart('2026-12-09')).toBe('2026-11-28');     // meeting Dec 8-9
    expect(fedBlackoutStart('2026-09-16')).toBe('2026-09-05');     // meeting Sep 15-16
  });
  it('ECB: one week before the first meeting day', () => {
    expect(ecbQuietStart('2026-12-17')).toBe('2026-12-09');
  });
});

describe('voters', () => {
  it('Fed 2026: Board + New York + the four rotating banks, roster as of the date', () => {
    const v = votersOf('FED', '2026-10-01').map(m => m.name);
    expect(v).toHaveLength(12);
    expect(v).toContain('Kevin Warsh');
    expect(v).not.toContain('Stephen Miran');
    expect(votersOf('FED', '2026-03-01').map(m => m.name)).toContain('Stephen Miran');   // before Warsh took the seat
  });
});

describe('tone–pricing gap', () => {
  // tone rises for 30 days while the yield stays flat; the yield then catches up within 3 days and holds
  const index: IndexPoint[] = Array.from({ length: 70 }, (_, i) => ({
    date: addDays('2026-01-01', i), comms: i < 30 ? i * 0.01 : 0.3 + (i % 3) * 0.002, headline: 0,
  }));
  const yields = Array.from({ length: 90 }, (_, i) => ({ date: addDays('2026-01-01', i),
    value: 4 + (i % 2) * 0.005 + (i < 30 ? 0 : i < 33 ? (i - 29) * 0.1 : 0.3) }));
  const g = tonePricingGap(index, yields, 10);
  it('positive gap while words move ahead of pricing', () => {
    const mid = g.points.find(p => p.date === addDays('2026-01-01', 25))!;
    expect(mid.gap).toBeGreaterThan(0);
  });
  it('gap predicts the later yield move', () => {
    expect(g.predictiveCorr).not.toBeNull();
    expect(g.predictiveCorr!).toBeGreaterThan(0);
  });
});

describe('swing-voter map', () => {
  const items = [
    item('FED', '2026-11-10', 'Waller: outlook', 0.4), item('FED', '2026-11-12', 'Logan: inflation', 0.6),
    item('FED', '2026-11-05', 'Williams: economy', 0.05), item('FED', '2026-11-01', 'Kashkari: policy', -0.2),
    item('FED', '2026-11-03', 'Paulson: labor', -0.3),
  ];
  const m = swingVoterMap(items, 'FED', '2026-11-29');
  it('median voter and swing band', () => {
    expect(m.median).toBe(0.05);
    expect(m.medianVoter).toBe('John Williams');
    expect(m.voters.find(v => v.name === 'John Williams')!.swing).toBe(true);
    expect(m.hawks).toBe(3);
    expect(m.doves).toBe(2);
    expect(m.toFlip).toBe(1);
    expect(m.silent).toContain('Kevin Warsh');
  });
  it('marks the latest dissenters, including silent ones', () => {
    const d = swingVoterMap(items, 'FED', '2026-11-29', 120, 30, { meeting: '2026-10-28', dissenters: 'Lisa D. Cook and Beth M. Hammack', preferred: 'hike' });
    expect(d.voters.find(v => v.name === 'Beth Hammack')!.dissent).toBe('hike');
    expect(d.voters.find(v => v.name === 'Lisa Cook')!.dissent).toBe('hike');
    expect(d.voters.find(v => v.name === 'Christopher Waller')!.dissent).toBeNull();
  });
});

describe('last word before blackout', () => {
  const items = [
    item('FED', '2026-08-25', 'Logan: inflation still too high', 0.6),     // in window (Aug 22 – Sep 5)
    item('FED', '2026-09-02', 'Waller: ready to act', 0.5),
    item('FED', '2026-08-01', 'Waller: patience', 0.05),                   // prior window
    item('FED', '2026-09-08', 'Logan: in blackout', 0.9),                  // inside blackout: ignored
  ];
  const lw = lastWordBeforeBlackout(items, 'FED', { date: '2026-09-16', bps: 25 });
  it('scores voters in the 14 days before the blackout', () => {
    expect(lw.blackoutStart).toBe('2026-09-05');
    expect(lw.windowStart).toBe('2026-08-22');
    expect(lw.n).toBe(2);
    expect(lw.lastWord).toBe(0.55);
    expect(lw.prior).toBe(0.05);
    expect(lw.shift).toBe(0.5);
  });
  it('hit rate counts moves only', () => {
    expect(lastWordHitRate([lw, { ...lw, bps: 0 }])).toEqual({ hits: 1, total: 1, rate: 1 });
  });
});

describe('reaction elasticity', () => {
  const items: Item[] = [];
  // Each CPI release of score s is followed by a tone rise of 0.5·s
  for (let k = 0; k < 6; k++) {
    const d = addDays('2026-01-10', k * 40), s = k % 2 ? 0.6 : -0.4;
    items.push(item('FED', d, 'CPI release', s, { is_statistical: true, stat_metric: 'CPI YoY' } as Partial<Item>));
    items.push(item('FED', addDays(d, -5), 'Waller: before', 0.1));
    items.push(item('FED', addDays(d, 5), 'Waller: after', 0.1 + 0.5 * s));
  }
  it('slope of tone change on release score', () => {
    const e = reactionElasticity(items, 'FED', '2026-12-01');
    expect(e[0].metric).toBe('CPI YoY');
    expect(e[0].recent).toBeCloseTo(0.5, 3);
  });
});

describe('lead-lag', () => {
  // ECB repeats the Fed's weekly moves two weeks later
  const moves = [0.05, -0.02, 0.08, 0.01, -0.06, 0.04, 0.07, -0.03, 0.02, -0.05, 0.06, 0.0, 0.03, -0.04];
  const fed: IndexPoint[] = [], ecb: IndexPoint[] = [];
  let f = 0, e = 0;
  moves.forEach((m, i) => {
    f += m; e += i >= 2 ? moves[i - 2] : 0;
    fed.push({ date: addDays('2026-01-05', i * 7), comms: f, headline: 0 });
    ecb.push({ date: addDays('2026-01-05', i * 7), comms: e, headline: 0 });
  });
  it('finds the two-week lag', () => {
    const ll = leadLag(fed, ecb, 4);
    expect(ll.best!.lag).toBe(2);
    expect(ll.best!.corr).toBeGreaterThan(0.9);
    expect(ll.latest).not.toBeNull();
  });
  it('correlation basics', () => {
    expect(correlation([1, 2, 3, 4, 5], [2, 4, 6, 8, 10])).toBe(1);
  });
});
