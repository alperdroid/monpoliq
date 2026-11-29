import { describe, it, expect } from 'vitest';
import { dataSurprise } from '@/lib/data-surprise';
import type { Item } from '@/lib/edge-signals';

const print = (date: string, metric: string, value: number, w = 3): Item & { stat_value: number } => ({
  bank: 'FED', source: 'FRED', title: `${metric} ${date}`, item_date: date, is_statistical: true,
  net_score: 0.5, stat_weight: w, stat_metric: metric, stat_value: value,
});

// CPI alternating 3.0 / 3.1 for six months, then a jump
const cpi = ['2026-04-10', '2026-05-10', '2026-06-10', '2026-07-10', '2026-08-10', '2026-09-10'].map((d, i) => print(d, 'CPI YoY', i % 2 ? 3.1 : 3.0));

describe('data surprise', () => {
  it('a print above its trend is a hawkish surprise; steady inflation is none however high', () => {
    const hot = dataSurprise([...cpi, print('2026-10-10', 'CPI YoY', 3.4)], 'FED', '2026-10-31');
    expect(hot.prints).toHaveLength(1);
    expect(hot.prints[0].score).toBeGreaterThan(0.5);
    const steady = dataSurprise([...cpi, print('2026-10-10', 'CPI YoY', 3.1)], 'FED', '2026-10-31');
    expect(Math.abs(steady.index!)).toBeLessThan(1e-9);
  });

  it('lower unemployment is a hawkish surprise', () => {
    const ur = ['2026-04-03', '2026-05-03', '2026-06-03', '2026-07-03', '2026-08-03', '2026-09-03'].map((d, i) => print(d, 'Unemployment', i % 2 ? 4.2 : 4.1));
    const s = dataSurprise([...ur, print('2026-10-03', 'Unemployment', 3.9)], 'FED', '2026-10-31');
    expect(s.prints[0].score).toBeGreaterThan(0);
  });

  it('leaves out market prices and series without enough history, and keeps a monthly history', () => {
    const s = dataSurprise([...cpi, print('2026-10-10', 'CPI YoY', 3.4), print('2026-10-20', '5Y Breakeven Inflation', 2.9, 2), print('2026-10-20', 'New Series', 1)], 'FED', '2026-10-31', 60, 6);
    expect(s.prints.map(p => p.metric)).toEqual(['CPI YoY']);
    expect(s.history).toHaveLength(6);
    expect(s.history[s.history.length - 1].date).toBe('2026-10-31');
  });
});
