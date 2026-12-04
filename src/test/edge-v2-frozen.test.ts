import { describe, it, expect } from 'vitest';
import { monthEndCallV2, EDGE_V2, V2_SPEC } from '@/lib/edge-v2';
import { monthEndCall, scoreRecorded, EDGE_MODEL, type EdgeRates } from '@/lib/edge-horizon';

// ─────────────────────────────────────────────────────────────────────────────
// edge-v2 is frozen like edge-v1: recorded calls are only comparable if every call is computed the same way.
// Same synthetic inputs as edge-model-frozen.test.ts. If this test fails, the change alters calls: give it a
// new version (edge-v3) instead of editing the numbers.
// ─────────────────────────────────────────────────────────────────────────────

const months: string[] = [];
for (let y = 2016; y <= 2020; y++) for (let m = 1; m <= 12; m++) if (y > 2016 || m >= 9) months.push(`${y}-${String(m).padStart(2, '0')}-15`);
const series = (base: number, amp: number, phase: number) =>
  months.map((date, i) => ({ date, value: Math.round((base + amp * Math.sin(i / 6 + phase) + 0.07 * Math.cos(i * 1.7)) * 1000) / 1000 }));
const rates: EdgeRates = {
  fed: { '3M': series(1.6, 0.5, 0), '6M': series(1.7, 0.55, 0.3), '1Y': series(1.8, 0.6, 0.6), '2Y': series(1.9, 0.6, 0.9) },
  ecb: { '3M': series(-0.6, 0.1, 0), '6M': series(-0.55, 0.1, 0.3), '1Y': series(-0.5, 0.12, 0.6), '2Y': series(-0.45, 0.15, 0.9),
    EUR6M: series(-0.3, 0.1, 0.2), EUR1Y: series(-0.2, 0.1, 0.4) },
};
const items = months.flatMap((date, i) => [
  { bank: 'FED', item_date: date, title: `Powell, Speech ${i}`, net_score: Math.round(0.3 * Math.sin(i / 6 + 0.5) * 1000) / 1000, is_statistical: false, source: 'Fed Speech' },
  { bank: 'FED', item_date: date.replace(/-15$/, '-20'), title: `Brainard, Speech ${i}`, net_score: Math.round((0.2 * Math.sin(i / 5) - 0.05) * 1000) / 1000, is_statistical: false, source: 'Fed Speech' },
]);
const pin = (x: number | undefined) => Math.round((x ?? NaN) * 1e6) / 1e6;
const pinned = (bank: 'FED' | 'ECB') => {
  const c = monthEndCallV2(items as never, bank, rates, '2019-09-30');
  return Object.fromEntries(([3, 6] as const).flatMap(H => (['market', 'model'] as const).map(v => {
    const k = c.calls[H][v]!;
    return [`${H}-${v}`, [pin(k.probs.hike), pin(k.probs.hold), pin(k.probs.cut), k.expectedBp]];
  })));
};

describe('edge-v2 (frozen)', () => {
  it('is edge-v2, recorded from the same month end as edge-v1, with the chosen fits', () => {
    expect(EDGE_V2.version).toBe('edge-v2');
    expect(EDGE_V2.firstCall).toBe(EDGE_MODEL.firstCall);
    expect(V2_SPEC.FED[3]).toEqual({ odds: { features: 'curve', board: true, pooled: false }, size: { features: 'curve', board: true, pooled: false } });
    expect(V2_SPEC.FED[6].odds).toEqual({ features: 'shared', board: false, pooled: true, ordered: true });
    expect(V2_SPEC.ECB[6].size).toEqual({ features: 'shared', board: true, pooled: true });
  });

  it('computes month-end calls exactly as when it was chosen', () => {
    expect(pinned('FED')).toEqual(FROZEN_V2.FED);
    expect(pinned('ECB')).toEqual(FROZEN_V2.ECB);
  });

  it('Fed 3 months is edge-v1 unchanged, and the market call is v1’s', () => {
    const v1 = monthEndCall(items as never, 'FED', rates, '2019-09-30'), v2 = monthEndCallV2(items as never, 'FED', rates, '2019-09-30', v1);
    expect(v2.calls[3].model).toEqual(v1.calls[3].board);
    expect(v2.calls[6].market).toEqual(v1.calls[6].market);
  });

  it('is judged like v1 once its horizon has passed', () => {
    const c = monthEndCallV2(items as never, 'FED', rates, '2019-06-30');
    const [three] = scoreRecorded([c], '2019-11-15');
    expect(three.outcome).toBe('cut');
    expect(three.scores.model?.errorBp).toBe(Math.round(Math.abs(c.calls[3].model!.expectedBp + 50)));
    expect(three.scores.board).toBeUndefined();
  });
});

const FROZEN_V2 = {
  FED: { '3-market': [0.187, 0.02, 0.793, -34.4], '3-model': [0.196, 0.02, 0.784, -30.7], '6-market': [0.41, 0.02, 0.57, -22.9], '6-model': [0.003, 0.177, 0.82, -20] },
  ECB: { '3-market': [0.017, 0.873, 0.109, -1.8], '3-model': [0.043, 0.853, 0.104, 0.1], '6-market': [0.019, 0.922, 0.059, -1.8], '6-model': [0.053, 0.77, 0.178, -4.7] },
};
