import { describe, it, expect } from 'vitest';
import { monthEndCall, scoreRecorded, callMonths, EDGE_MODEL, type EdgeRates } from '@/lib/edge-horizon';

// ─────────────────────────────────────────────────────────────────────────────
// The edge model is frozen (EDGE_MODEL.version): recorded calls are only comparable if every call is
// computed the same way. These numbers pin the computation on fixed synthetic inputs. If this test fails,
// the change alters calls: give it a new version (edge-v2) instead of editing the numbers.
// ─────────────────────────────────────────────────────────────────────────────

// deterministic monthly series, 2016-09 to 2020-12: a slow cycle plus a wobble
const months: string[] = [];
for (let y = 2016; y <= 2020; y++) for (let m = 1; m <= 12; m++) if (y > 2016 || m >= 9) months.push(`${y}-${String(m).padStart(2, '0')}-15`);
const series = (base: number, amp: number, phase: number) =>
  months.map((date, i) => ({ date, value: Math.round((base + amp * Math.sin(i / 6 + phase) + 0.07 * Math.cos(i * 1.7)) * 1000) / 1000 }));
const rates: EdgeRates = {
  fed: { '3M': series(1.6, 0.5, 0), '6M': series(1.7, 0.55, 0.3), '1Y': series(1.8, 0.6, 0.6), '2Y': series(1.9, 0.6, 0.9) },
  ecb: { '3M': series(-0.6, 0.1, 0), '6M': series(-0.55, 0.1, 0.3), '1Y': series(-0.5, 0.12, 0.6), '2Y': series(-0.45, 0.15, 0.9),
    EUR6M: series(-0.3, 0.1, 0.2), EUR1Y: series(-0.2, 0.1, 0.4) },
};
// Board speeches (Fed Board "Surname, Title" form), two a month, tone following the cycle
const items = months.flatMap((date, i) => [
  { bank: 'FED', item_date: date, title: `Powell, Speech ${i}`, net_score: Math.round(0.3 * Math.sin(i / 6 + 0.5) * 1000) / 1000, is_statistical: false, source: 'Fed Speech' },
  { bank: 'FED', item_date: date.replace(/-15$/, '-20'), title: `Brainard, Speech ${i}`, net_score: Math.round((0.2 * Math.sin(i / 5) - 0.05) * 1000) / 1000, is_statistical: false, source: 'Fed Speech' },
]);

describe('frozen edge model', () => {
  it('is edge-v1, recorded from November 2026', () => {
    expect(EDGE_MODEL.version).toBe('edge-v1');
    expect(EDGE_MODEL.firstCall).toBe('2026-11-30');
    expect(callMonths('2026-11-30')).toEqual(['2026-11-30']);
    expect(callMonths('2026-12-01')).toEqual(['2026-11-30']);
    expect(callMonths('2027-01-15')).toEqual(['2026-11-30', '2026-12-31']);
    expect(callMonths('2026-11-29')).toEqual([]);
  });

  it('computes a month-end call exactly as when it was frozen', () => {
    const c = monthEndCall(items as never, 'FED', rates, '2019-09-30');
    const pin = (x: number | undefined) => Math.round((x ?? NaN) * 1e6) / 1e6;
    const got = Object.fromEntries(([3, 6] as const).flatMap(H => (['market', 'board', 'voters'] as const).map(v => {
      const k = c.calls[H][v]!;
      return [`${H}-${v}`, [pin(k.probs.hike), pin(k.probs.hold), pin(k.probs.cut), k.expectedBp]];
    })));
    expect({ board: c.inputs.board, offFloor: c.inputs.offFloor, n: c.inputs.market[3]!.length }).toEqual(FROZEN_INPUTS);
    expect(got).toEqual(FROZEN_CALLS);
  });

  it('judges a recorded call once its horizon has passed', () => {
    const c = monthEndCall(items as never, 'FED', rates, '2019-06-30');
    const [three, six] = scoreRecorded([c], '2019-11-15');
    expect(three.due).toBe('2019-09-30');
    expect(three.changeBp).toBe(-50);                     // cuts on 31 Jul and 18 Sep 2019
    expect(three.outcome).toBe('cut');
    expect(three.scores.market?.errorBp).toBe(Math.round(Math.abs(c.calls[3].market!.expectedBp + 50)));
    expect(six.outcome).toBeNull();                       // due 31 Dec 2019
  });
});

const FROZEN_INPUTS = {board: 0.059, offFloor: 1, n: 5};
const FROZEN_CALLS = {
  '3-market': [0.187, 0.02, 0.793, -34.4],
  '3-board': [0.196, 0.02, 0.784, -30.7],
  '3-voters': [0.196, 0.02, 0.784, -30.7],
  '6-market': [0.41, 0.02, 0.57, -22.9],
  '6-board': [0.401, 0.02, 0.579, -38.9],
  '6-voters': [0.401, 0.02, 0.579, -38.9],
};
