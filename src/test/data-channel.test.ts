import { describe, it, expect } from 'vitest';
import { statsAggregate, latestDataPrints, publishedIndex, type WeightableItem } from '@/lib/scoring-weights';

const NOW = new Date('2026-11-29T12:00:00Z');
const stat = (date: string, metric: string, score: number, w = 3, extra: Partial<WeightableItem> = {}): WeightableItem => ({
  bank: 'FED', source: 'FRED', title: `${metric}: ${date}`, item_date: date, is_statistical: true,
  net_score: score, stat_weight: w, stat_metric: metric, ...extra,
});

describe('data channel', () => {
  it('leaves the curve spread out and keeps the 5-year breakeven, once', () => {
    const items = [stat('2026-11-23', '5Y Breakeven Inflation', 0.3, 2), stat('2026-11-24', '5Y Breakeven Inflation', -0.2, 2),
      stat('2026-11-24', '10Y-2Y Spread', 0.1, 1), stat('2026-11-10', 'CPI YoY', 0.9)];
    const a = statsAggregate(items, 'FED', NOW);
    expect(a.n).toBe(2);
    expect(a.avg).toBeCloseTo((0.9 * 1.5 + -0.2 * 1) / 2.5, 3);
  });

  it('counts each series once, at its latest print', () => {
    const claims = ['2026-11-05', '2026-11-12', '2026-11-19'].map((d, i) => stat(d, 'Initial Claims (4wk chg)', [-0.5, -0.5, 0.2][i], 2));
    const prints = latestDataPrints([...claims, stat('2026-10-14', 'CPI YoY', 0.9), stat('2026-11-10', 'CPI YoY', 0.97)]);
    expect(prints.map(p => `${p.stat_metric} ${p.item_date}`).sort()).toEqual(['CPI YoY 2026-11-10', 'Initial Claims (4wk chg) 2026-11-19']);
  });

  it('has no recency decay inside the window: weight is the series importance only', () => {
    // CPI (weight 3) printed 19 days ago, industrial production (weight 2) 5 days ago
    const a = statsAggregate([stat('2026-11-10', 'CPI YoY', 0.97, 3), stat('2026-11-24', 'Ind Prod', -0.43, 2)], 'FED', NOW);
    const expected = (0.97 * 1.5 + -0.43 * 1) / 2.5;
    expect(a.avg).toBeCloseTo(expected, 3);
  });

  it('treats each survey as its own series', () => {
    const s1 = stat('2026-10-20', 'Survey', 0.3, 1, { source: 'ECB Press', title: 'Bank lending survey Q3', bank: 'ECB' });
    const s2 = stat('2026-11-05', 'Survey', -0.2, 1, { source: 'ECB Press', title: 'Survey of Monetary Analysts', bank: 'ECB' });
    expect(statsAggregate([s1, s2], 'ECB', NOW).n).toBe(2);
  });

  it('is what the published index uses for its data channel', () => {
    const items = [
      stat('2026-11-10', 'CPI YoY', 0.97), stat('2026-10-14', 'CPI YoY', 0.5),
      ...Array.from({ length: 9 }, (_, i) => stat(`2026-11-${String(10 + i).padStart(2, '0')}`, '10Y-2Y Spread', -0.3, 1)),
    ];
    const idx = publishedIndex(items, 'FED', NOW);
    expect(idx.stats.n).toBe(1);
    expect(idx.stats.avg).toBe(0.97);
  });
});
