import { describe, it, expect } from 'vitest';
import { offFloor, addMonths, monthEnds, marketInputs, boardMedian, ridge, bankEdge, type EdgeRates } from '@/lib/edge-horizon';
import { policyActionAnchor } from '@/lib/scoring-weights';
import { policyRateOn } from '@/data/meeting-schedule';

const flat = (v: number) => [{ date: '2016-09-01', value: v }];
const rates = (fed: number, ecb: number): EdgeRates => ({
  fed: { '3M': flat(fed), '6M': flat(fed), '1Y': flat(fed), '2Y': flat(fed) },
  ecb: { '3M': flat(ecb), '6M': flat(ecb), '1Y': flat(ecb), '2Y': flat(ecb), EUR6M: flat(ecb), EUR1Y: flat(ecb) },
});
const speech = (bank: string, date: string, title: string, net_score: number, source = 'Fed Speech') =>
  ({ bank, item_date: date, title, net_score, is_statistical: false, source });

describe('edge horizon basics', () => {
  it('knows when rates sit at the floor', () => {
    expect(offFloor('FED', '2021-06-30')).toBe(0);
    expect(offFloor('FED', '2023-01-31')).toBe(1);
    expect(offFloor('ECB', '2021-06-30')).toBe(0);   // deposit rate −0.50%
    expect(offFloor('ECB', '2022-09-30')).toBe(1);   // back to zero in July 2022, then up
  });

  it('steps through month ends', () => {
    expect(addMonths('2026-11-30', 3)).toBe('2027-02-28');
    expect(monthEnds('2024-01-31', '2024-04-30')).toEqual(['2024-01-31', '2024-02-29', '2024-03-31', '2024-04-30']);
  });

  it('reads what the curve prices against the policy rate, plus recent rate actions', () => {
    const x = marketInputs('FED', 3, '2026-11-30', rates(4.32, 2.8))!;
    expect(x).toHaveLength(5);                                                      // 3M, 6M, 1Y, 2Y + actions
    expect(x[0]).toBeCloseTo(4.32 - (policyRateOn('FED', '2026-11-30') - 0.125), 6);
    expect(x[4]).toBe(policyActionAnchor('FED', new Date('2026-11-30T23:59:59Z')).score);
    expect(marketInputs('ECB', 3, '2026-11-30', rates(4, 2.8))).toHaveLength(7);   // AAA 3M–2Y, Euribor 6M/1Y + actions
    expect(marketInputs('ECB', 6, '2026-11-30', rates(4, 2.8))).toEqual(marketInputs('ECB', 3, '2026-11-30', rates(4, 2.8)));   // same benchmark at both horizons
    expect(marketInputs('FED', 3, '2016-06-30', rates(4, 2.8))).toBeNull();          // before the series starts
  });

  it('takes the median of Board members only', () => {
    const items = [
      speech('FED', '2026-11-10', 'Waller, Outlook', 0.6), speech('FED', '2026-11-12', 'Barr, Outlook', 0.2),
      speech('FED', '2026-11-14', 'Cook, Outlook', -0.1),
      { ...speech('FED', '2026-11-15', 'John C. Williams: Outlook', -0.9), source: 'BIS Speech' },   // New York Fed president: not the Board
    ];
    const b = boardMedian(items as never, 'FED', '2026-11-30');
    expect(b.n).toBe(3);
    expect(b.value).toBeCloseTo(0.2, 6);
    expect(b.member).toMatch(/Barr/);
  });

  it('ridge recovers a linear relation', () => {
    const X = Array.from({ length: 40 }, (_, i) => [i / 10]);
    const f = ridge(X, X.map(([x]) => 2 * x + 1), 0.001);
    expect(f([3])).toBeCloseTo(7, 2);
  });
});

describe('edge horizon record', () => {
  const e = bankEdge([], 'FED', rates(4.32, 2.8), '2026-12-01');
  it('scores months from 2019 only once their outcome was known, and calls today', () => {
    const r3 = e.views[3].record, r6 = e.views[6].record;
    expect(r3.from).toBe('2019-01-31');
    expect(r3.months.at(-1)!.date <= addMonths('2026-12-01', -3)).toBe(true);
    expect(r6.months.at(-1)!.date <= addMonths('2026-12-01', -6)).toBe(true);
    expect(e.views[3].market).not.toBeNull();
  });
  it('without Board communications the edge model is the market model', () => {
    const v = e.views[6];
    expect(v.edge!.probs).toEqual(v.market!.probs);
    expect(v.record.edge.brier).toBe(v.record.market.brier);
  });
});
