import { describe, it, expect } from 'vitest';
import { buildTrackRecord, summarize, brier, fromCacheRows, type StoredPrediction } from '@/lib/track-record';

const meetings = [
  { bank: 'FED', date: '2026-07-29', bps: 0 },
  { bank: 'FED', date: '2026-09-16', bps: 25 },
  { bank: 'FED', date: '2026-10-28', bps: 0 },
  { bank: 'FED', date: '2026-12-09' },               // not decided
];
const p = (created_at: string, hike: number, hold: number, cut: number, market?: [number, number, number]): StoredPrediction =>
  ({ created_at, bank: 'FED', probs: { hike, hold, cut }, market: market ? { hike: market[0], hold: market[1], cut: market[2] } : null });

describe('track record', () => {
  it('brier', () => {
    expect(brier({ hike: 0, hold: 1, cut: 0 }, 'hold')).toBe(0);
    expect(brier({ hike: 0, hold: 1, cut: 0 }, 'hike')).toBe(2);
  });

  const preds = [
    p('2026-08-20T10:00:00Z', 0.2, 0.7, 0.1),                       // 27 days before Sep
    p('2026-09-15T10:00:00Z', 0.6, 0.4, 0, [0.8, 0.2, 0]),          // day before Sep: final
    p('2026-09-16T19:00:00Z', 0.9, 0.1, 0),                         // decision day: excluded
    p('2026-10-27T10:00:00Z', 0.3, 0.7, 0),                         // final for Oct
    p('2026-12-01T10:00:00Z', 0.5, 0.5, 0),                         // Dec not decided
  ];
  const rec = buildTrackRecord(preds, meetings);

  it('targets the next meeting and excludes decision days and undecided meetings', () => {
    expect(rec.map(r => r.date)).toEqual(['2026-10-28', '2026-09-16']);
    const sep = rec.find(r => r.date === '2026-09-16')!;
    expect(sep.outcome).toBe('hike');
    expect(sep.final!.made).toBe('2026-09-15');
    expect(sep.final!.hit).toBe(true);
    expect(sep.weekBefore!.made).toBe('2026-08-20');
    expect(sep.predictions).toBe(2);
    expect(sep.baselinePersist).toBe(2);                          // July held, September hiked
    expect(sep.final!.market!.brier).toBeCloseTo(0.04 + 0.04, 6);
  });

  it('summary compares with baselines and the market', () => {
    const s = summarize(rec);
    expect(s.meetings).toBe(2);
    expect(s.hitRate).toBe(1);
    expect(s.brierHold).toBe(1);                                  // one hold (0), one hike (2)
    expect(s.marketMeetings).toBe(1);
  });

  it('reads prediction_cache rows', () => {
    const rows = fromCacheRows([{ created_at: '2026-09-15T10:00:00Z', fed_hike: '0.6', fed_hold: '0.4', fed_cut: '0', ecb_hike: null }]);
    expect(rows).toHaveLength(1);
    expect(rows[0].probs.hike).toBe(0.6);
    expect(rows[0].market).toBeNull();
  });
});
