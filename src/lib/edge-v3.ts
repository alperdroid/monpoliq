// ─────────────────────────────────────────────────────────────────────────────
// edge-v3 (Dec 2026, owner's choice): edge-v2's fits unchanged, with the Board's median tone taken from monetary-policy
// communications only: speeches Layer 1 tagged macro-adjacent (structural, financial-stability, research: e.g. Schnabel's
// "Made in Europe", read by the frozen scorer as dovish for its words on investment and financing) are left out.
// Walk-forward 2019–26 against v2 on the same months (Brier; bp error): Fed 3m 0.343 → 0.334, 32.7 → 31.3bp; Fed 6m
// odds unchanged (that fit has no Board tone), 72.0 → 71.0bp; ECB 3m 0.195 → 0.180, 19.8bp; ECB 6m 0.352 → 0.345,
// 39.2 → 38.9bp. Better in 6 of 7 measures, −3.3% of v2's loss over all, t −1.49, better in 57 of 92 months: consistent,
// not significant. Recorded beside v1 and v2. FROZEN (src/test/edge-v3-frozen.test.ts): a change is edge-v4.
// Tried as additions to v3 and not adopted (Dec 2026; rule: better in 2019–22 and 2023–26, Newey–West t < −2): the owner's
// inflation study (bondpredictor; real-time median of 16 models, made at each month end with CPI/HICP up to the month before;
// horizon-matched 3m/6m): forecast − latest y/y and forecast − 2, for the bank's own economy. 0 passes in 16 (bank × horizon ×
// odds/size × signal); best Fed 3m odds 0.334 → 0.312, t −1.63, better in 2023–26 only. The curve already prices it.
// ─────────────────────────────────────────────────────────────────────────────

import { boardMedian, monthEndCall, type Bank, type BankEdge, type EdgeCallRecord, type EdgeRates, type Horizon, type Median } from '@/lib/edge-horizon';
import { edgeV2, monthEndCallV2, type V2View } from '@/lib/edge-v2';
import type { Item } from '@/lib/edge-signals';

export const EDGE_V3 = {
  version: 'edge-v3',
  chosenOn: '2026-12-07',
  /** Recorded from the same month end as v1 and v2: its outcome was not known when v3 was chosen. */
  firstCall: '2026-11-30',
} as const;

const relevanceOf = (i: Item) => (i as unknown as { policy_dimensions?: { relevance?: string } }).policy_dimensions?.relevance;

// one filtered list per communications list, so the Board medians are memoised once (mediansAt caches per list)
const policyCache = new WeakMap<Item[], Item[]>();
/** The communications v3 reads the Board's tone from: everything except what Layer 1 tagged macro-adjacent. */
export function policyItems(items: Item[]): Item[] {
  let p = policyCache.get(items);
  if (!p) { p = items.filter(i => relevanceOf(i) !== 'macro-adjacent'); policyCache.set(items, p); }
  return p;
}

/** v3's Board median tone as of `date` (what the panel shows beside v3's calls). */
export const boardMedianV3 = (items: Item[], bank: Bank, date: string): Median => boardMedian(policyItems(items), bank, date);

/** v3 for both banks and horizons: v2's computation on the policy communications (v1's market calls stay the benchmark). */
export function edgeV3(items: Item[], rates: EdgeRates, today: string, v1: Record<Bank, BankEdge>): Record<Bank, Record<Horizon, V2View>> {
  return edgeV2(policyItems(items), rates, today, v1);
}

/** v3's month-end call, stored like v2's (market + model) under version 'edge-v3'. */
export function monthEndCallV3(items: Item[], bank: Bank, rates: EdgeRates, asOf: string, v1Call?: EdgeCallRecord): EdgeCallRecord {
  const v1c = v1Call ?? monthEndCall(items, bank, rates, asOf);
  const c = monthEndCallV2(policyItems(items), bank, rates, asOf, v1c);
  return { ...c, version: EDGE_V3.version, inputs: { ...c.inputs, board: boardMedianV3(items, bank, asOf).value ?? 0 } };
}
