import { describe, it, expect } from 'vitest';
import { monthEndCallV3, policyItems, EDGE_V3 } from '@/lib/edge-v3';
import { monthEndCallV2, EDGE_V2 } from '@/lib/edge-v2';
import type { EdgeRates } from '@/lib/edge-horizon';

// ─────────────────────────────────────────────────────────────────────────────
// edge-v3 is frozen like v1 and v2. Same synthetic inputs as the v1/v2 frozen tests, plus dovish structural (macro-
// adjacent) speeches, which v3 leaves out of the Board's tone. If this fails, the change alters calls: make it edge-v4.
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
const policy = months.flatMap((date, i) => [
  { bank: 'FED', item_date: date, title: `Powell, Speech ${i}`, net_score: Math.round(0.3 * Math.sin(i / 6 + 0.5) * 1000) / 1000, is_statistical: false, source: 'Fed Speech', policy_dimensions: { relevance: 'policy' } },
  { bank: 'FED', item_date: date.replace(/-15$/, '-20'), title: `Brainard, Speech ${i}`, net_score: Math.round((0.2 * Math.sin(i / 5) - 0.05) * 1000) / 1000, is_statistical: false, source: 'Fed Speech', policy_dimensions: { relevance: 'policy' } },
]);
const structural = months.filter((_, i) => i % 3 === 0).map((date, i) => (
  { bank: 'FED', item_date: date.replace(/-15$/, '-25'), title: `Brainard, Structural ${i}`, net_score: -0.4, is_statistical: false, source: 'Fed Speech', policy_dimensions: { relevance: 'macro-adjacent' } }));
const items = [...policy, ...structural];
const pin = (x: number | undefined) => Math.round((x ?? NaN) * 1e6) / 1e6;
const model = (c: ReturnType<typeof monthEndCallV3>) => Object.fromEntries(([3, 6] as const).map(H => {
  const k = c.calls[H].model!;
  return [H, [pin(k.probs.hike), pin(k.probs.hold), pin(k.probs.cut), k.expectedBp]];
}));

describe('edge-v3 (frozen)', () => {
  it('is edge-v3, recorded from the same month end as v1 and v2', () => {
    expect(EDGE_V3.version).toBe('edge-v3');
    expect(EDGE_V3.firstCall).toBe(EDGE_V2.firstCall);
  });

  it('leaves macro-adjacent communications out of the Board’s tone', () => {
    expect(policyItems(items as never)).toHaveLength(policy.length);
    expect(policyItems(items as never)).toBe(policyItems(items as never));     // one list per input: medians memoised once
  });

  it('computes month-end calls exactly as when it was chosen', () => {
    const c = monthEndCallV3(items as never, 'FED', rates, '2019-09-30');
    expect(c.version).toBe('edge-v3');
    expect(model(c)).toEqual(FROZEN_V3);
    expect(c.inputs.board).toBe(0.059);
  });

  it('is v2 on the policy communications: structural speeches move v2 but not v3', () => {
    const v3 = monthEndCallV3(items as never, 'FED', rates, '2019-09-30');
    expect(model(v3)).toEqual(model(monthEndCallV2(policy as never, 'FED', rates, '2019-09-30')));
    expect(model(monthEndCallV2(items as never, 'FED', rates, '2019-09-30'))).not.toEqual(model(v3));
  });
});

const FROZEN_V3 = { 3: [0.196, 0.02, 0.784, -30.7], 6: [0.003, 0.177, 0.82, -20] };
