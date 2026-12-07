// ─────────────────────────────────────────────────────────────────────────────
// edge-v2: the best of every variant tested against edge-v1 (Dec 2026, owner's choice: "the best model out of all
// tests"), picked per bank and horizon, separately for the odds (Brier) and the size of the move (bp error), on the
// walk-forward record 2019–26. Market and economic signals only. Candidates: v1; one horizon-matched spread; level +
// slope; an ordered logit; Fed and ECB pooled; ordered + pooled; the Empirical corner's rule gap; each with and without
// the Board's median tone.
//
//               odds                                                size (ridge)
//   Fed 3m      v1's own (hike and cut logits, curve + Board tone)  v1's own (curve + Board tone)
//   Fed 6m      ordered logit, shared tenors, pooled with the ECB   the 6-month spread + Board tone
//   ECB 3m/6m   ordered logit, shared tenors + Board tone, pooled   shared tenors + Board tone, pooled with the Fed
//
// Walk-forward 2019–26 (Brier; bp error), v1 → v2: Fed 3m unchanged (0.343; 32.7bp); Fed 6m 0.672 → 0.623,
// 75.3 → 72.0bp; ECB 3m 0.334 → 0.195, 32.9 → 19.8bp; ECB 6m 0.628 → 0.352, 61.1 → 39.2bp. Pooling is what helps
// the ECB: on its own history it had never seen a hike before July 2022. Picked from ~16 candidates on the same
// history, so some of the gain is luck: v2's month-end calls are recorded like v1's, and v1 stays frozen beside it.
// FROZEN as edge-v2 (src/test/edge-v2-frozen.test.ts pins it): a change is edge-v3.
// Tried as additions and not adopted (Dec 2026): inflation expectations, each as published by the month end, as a level
// and as a 3-month change: US 5y and 5y5y breakevens, Michigan 1y (a month late on FRED), Cleveland Fed 1y; euro area:
// the European Commission's consumer price expectations (EA21). Most made v2 worse; the few small gains (best: Fed 6m odds
// 0.622 → 0.607 with the 5y5y change) were within chance (Newey–West t −0.3 to −0.8; better in 36, worse in 40 months).
// The curve already prices expected inflation. No free euro-area inflation-swap series exists to try.
// Also tried (Dec 2026; adopt only if better in both 2019–22 and 2023–26 and Newey–West t < −2), each as published by the
// month end: the Bauer–Swanson predictors of Fed surprises as a block (payrolls 12m, S&P 500 3m, 10y–3m slope 3m,
// commodities 3m), the Gilchrist–Zakrajšek excess bond premium, vacancies per unemployed, trimmed-mean PCE, median CPI,
// the NY Fed supply-chain index (both banks), policy uncertainty (US, Europe); level and 3-month change. One pass in 76
// comparisons (European policy uncertainty, ECB 6m odds 0.352 → 0.328, t −2.45), about what chance gives, with the sign
// the wrong way round (more uncertainty, more hikes: it stands in for the 2022 and 2026 inflation shocks): not adopted.
// Board tone from policy speeches only (macro-adjacent left out): better in 6 of 7 measures, −3.3% of v2's loss over all
// cells, t −1.49, better in 57 of 92 months: not significant; a definitional change for the owner to decide (edge-v3).
// ─────────────────────────────────────────────────────────────────────────────

import { ridge, boardMedian, offFloor, addMonths, monthEnds, marketInputs, HISTORY_START, SCORED_FROM, monthEndCall,
  type Bank, type Horizon, type EdgeRates, type BankEdge, type HorizonCall, type Score, type EdgeCallRecord, HORIZONS } from '@/lib/edge-horizon';
import { fitOrdered, predictOrdered, type Ordered } from '@/lib/ordered-logit';
import { fitDecisionModel, predictDecision } from '@/lib/empirical-model';
import { policyActionAnchor } from '@/lib/scoring-weights';
import { valueAt, type Item, type Obs } from '@/lib/edge-signals';
import { policyRateOn } from '@/data/meeting-schedule';
import { brier, actionOf, type Action } from '@/lib/track-record';

export const EDGE_V2 = {
  version: 'edge-v2',
  chosenOn: '2026-12-04',
  /** First month end recorded live (the same as v1's: its outcome was not known when v2 was chosen). */
  firstCall: '2026-11-30',
} as const;
const MIN_TRAIN = 18;

type FeatureSet = 'curve' | 'shared' | 'horizon';
/** `ordered` (odds only): one ordered logit; otherwise v1's separate hike and cut logits. */
interface FitSpec { features: FeatureSet; board: boolean; pooled: boolean; ordered?: boolean }
export const V2_SPEC: Record<Bank, Record<Horizon, { odds: FitSpec; size: FitSpec }>> = {
  FED: {
    3: { odds: { features: 'curve', board: true, pooled: false }, size: { features: 'curve', board: true, pooled: false } },
    6: { odds: { features: 'shared', board: false, pooled: true, ordered: true }, size: { features: 'horizon', board: true, pooled: false } },
  },
  ECB: {
    3: { odds: { features: 'shared', board: true, pooled: true, ordered: true }, size: { features: 'shared', board: true, pooled: true } },
    6: { odds: { features: 'shared', board: true, pooled: true, ordered: true }, size: { features: 'shared', board: true, pooled: true } },
  },
};

const BANKS: Bank[] = ['FED', 'ECB'];
const level = (bank: Bank, date: string) => policyRateOn(bank, date) - (bank === 'FED' ? 0.125 : 0);
const spreadOf = (s: Obs[], bank: Bank, date: string) => { const v = valueAt(s, date); return v == null ? null : v - level(bank, date); };
const anchorOf = (bank: Bank, date: string) => policyActionAnchor(bank, new Date(date + 'T23:59:59Z')).score;
const cls = (pp: number): Action => actionOf(Math.round(pp * 100));
const ordinal = (a: Action): Ordered => (a === 'cut' ? 0 : a === 'hike' ? 2 : 1);
const change = (bank: Bank, date: string, H: Horizon) => policyRateOn(bank, addMonths(date, H)) - policyRateOn(bank, date);

/** The inputs of one fit for a bank on a date; null when a series has no value yet. */
export function v2Inputs(items: Item[], bank: Bank, H: Horizon, date: string, rates: EdgeRates, spec: FitSpec, memo?: Map<string, number>): number[] | null {
  let x: number[] | null;
  if (spec.features === 'curve') x = marketInputs(bank, H, date, rates);
  else {
    const curve = bank === 'FED' ? rates.fed : rates.ecb;
    const tenors = spec.features === 'shared' ? (['3M', '6M', '1Y', '2Y'] as const) : ([H === 3 ? '3M' : '6M'] as const);
    const s = tenors.map(t => spreadOf(curve[t], bank, date));
    x = s.some(v => v == null) ? null : [...(s as number[]), anchorOf(bank, date), ...(spec.features === 'shared' ? [bank === 'ECB' ? 1 : 0] : [])];
  }
  if (!x || !spec.board) return x;
  const key = `${bank}|${date}`;
  let tone = memo?.get(key);
  if (tone == null) { tone = (boardMedian(items, bank, date).value ?? 0) * offFloor(bank, date); memo?.set(key, tone); }
  return [...x, tone];
}

interface Row { bank: Bank; date: string; x: number[]; change: number }

/** Training rows for a fit: the bank's own months, or both banks' when pooled; only outcomes known by `cutoff`. */
function rowsFor(items: Item[], bank: Bank, H: Horizon, rates: EdgeRates, spec: FitSpec, months: string[], memo: Map<string, number>) {
  return (spec.pooled ? BANKS : [bank]).flatMap(b => months.flatMap(date => {
    const x = v2Inputs(items, b, H, date, rates, spec, memo);
    return x ? [{ bank: b, date, x, change: change(b, date, H) }] : [];
  }));
}
const known = (rows: Row[], H: Horizon, cutoff: string) => rows.filter(r => addMonths(r.date, H) <= cutoff);

function callFrom(ordered: boolean, oddsTrain: Row[], sizeTrain: Row[], oddsX: number[], sizeX: number[]): HorizonCall {
  const probs = ordered
    ? predictOrdered(fitOrdered(oddsTrain.map(r => r.x), oddsTrain.map(r => ordinal(cls(r.change)))), oddsX)
    : predictDecision(fitDecisionModel(oddsTrain.map((r, i) => ({ bank: r.bank, date: String(i), x: r.x, outcome: cls(r.change) }))), oddsX);
  const f = ridge(sizeTrain.map(r => r.x), sizeTrain.map(r => r.change));
  return { probs, expectedBp: Math.round(f(sizeX) * 1000) / 10 };
}

export interface V2Record {
  from: string | null;
  market: Score;
  model: Score;
  periods: { label: string; market: Score; model: Score }[];
  modelBetterMonths: number;
}
export interface V2View { bank: Bank; horizon: Horizon; asOf: string; call: HorizonCall | null; record: V2Record }

const score = (rows: { b: number; se: number }[]): Score => ({
  n: rows.length,
  brier: rows.length ? Math.round(rows.reduce((s, r) => s + r.b, 0) / rows.length * 1000) / 1000 : null,
  rmseBp: rows.length ? Math.round(Math.sqrt(rows.reduce((s, r) => s + r.se, 0) / rows.length) * 1000) / 10 : null,
});

/**
 * v2 for both banks and horizons: the call as of `today` and its walk-forward record, on the same months as v1's record
 * (v1's market call there is the benchmark), each month fitted only on months whose outcome was known by then.
 */
export function edgeV2(items: Item[], rates: EdgeRates, today: string, v1: Record<Bank, BankEdge>): Record<Bank, Record<Horizon, V2View>> {
  const memo = new Map<string, number>();
  const y = +today.slice(0, 4), m0 = +today.slice(5, 7) - 1;
  const monthEnd = (yy: number, mm: number) => new Date(Date.UTC(yy, mm + 1, 0)).toISOString().slice(0, 10);
  const lastMonthEnd = monthEnd(y, m0) === today ? today : monthEnd(y, m0 - 1);
  const months = monthEnds(HISTORY_START, lastMonthEnd);
  const out = {} as Record<Bank, Record<Horizon, V2View>>;
  for (const bank of BANKS) {
    out[bank] = {} as Record<Horizon, V2View>;
    for (const H of HORIZONS) {
      const spec = V2_SPEC[bank][H];
      const oddsRows = rowsFor(items, bank, H, rates, spec.odds, months, memo);
      const sizeRows = rowsFor(items, bank, H, rates, spec.size, months, memo);
      const own = (rs: Row[]) => rs.filter(r => r.bank === bank).length;
      const scored: { date: string; b: number; se: number; bm: number; sm: number }[] = [];
      for (const m of v1[bank].views[H].record.months) {
        if (m.date < SCORED_FROM) continue;
        const ox = v2Inputs(items, bank, H, m.date, rates, spec.odds, memo), sx = v2Inputs(items, bank, H, m.date, rates, spec.size, memo);
        const ot = known(oddsRows, H, m.date), st = known(sizeRows, H, m.date);
        if (!ox || !sx || own(ot) < MIN_TRAIN || own(st) < MIN_TRAIN) continue;
        const c = callFrom(!!spec.odds.ordered, ot, st, ox, sx), ch = m.changeBp / 100;
        scored.push({ date: m.date, b: brier(c.probs, m.outcome), se: (c.expectedBp / 100 - ch) ** 2,
          bm: brier(m.market.probs, m.outcome), sm: (m.market.expectedBp / 100 - ch) ** 2 });
      }
      const part = (a: string, z: string) => scored.filter(r => r.date >= a && r.date <= z);
      const rec = (rs: typeof scored) => ({ market: score(rs.map(r => ({ b: r.bm, se: r.sm }))), model: score(rs.map(r => ({ b: r.b, se: r.se }))) });
      const ox = v2Inputs(items, bank, H, today, rates, spec.odds, memo), sx = v2Inputs(items, bank, H, today, rates, spec.size, memo);
      const ot = known(oddsRows, H, today), st = known(sizeRows, H, today);
      out[bank][H] = {
        bank, horizon: H, asOf: today,
        call: ox && sx && own(ot) >= MIN_TRAIN && own(st) >= MIN_TRAIN ? callFrom(!!spec.odds.ordered, ot, st, ox, sx) : null,
        record: {
          from: scored[0]?.date ?? null, ...rec(scored),
          periods: [
            { label: '2019–22', ...rec(part('2019-01-01', '2022-12-31')) },
            { label: `2023–${today.slice(2, 4)}`, ...rec(part('2023-01-01', '9999-12-31')) },
          ],
          modelBetterMonths: scored.filter(r => r.b < r.bm).length,
        },
      };
    }
  }
  return out;
}

/**
 * v2's call as of a month end, stored like v1's (version 'edge-v2'): the market benchmark (v1's market call, from the
 * same data) and v2's model. Only data dated on or before `asOf`; fits on months whose outcome was known by then.
 */
export function monthEndCallV2(items: Item[], bank: Bank, rates: EdgeRates, asOf: string, v1Call?: EdgeCallRecord): EdgeCallRecord {
  const memo = new Map<string, number>();
  const months = monthEnds(HISTORY_START, asOf);
  const v1c = v1Call ?? monthEndCall(items, bank, rates, asOf);
  const calls = {} as EdgeCallRecord['calls'];
  for (const H of HORIZONS) {
    const spec = V2_SPEC[bank][H];
    const ot = known(rowsFor(items, bank, H, rates, spec.odds, months, memo), H, asOf);
    const st = known(rowsFor(items, bank, H, rates, spec.size, months, memo), H, asOf);
    const ox = v2Inputs(items, bank, H, asOf, rates, spec.odds, memo), sx = v2Inputs(items, bank, H, asOf, rates, spec.size, memo);
    const own = (rs: Row[]) => rs.filter(r => r.bank === bank).length;
    calls[H] = {
      market: v1c.calls[H]?.market ?? null,
      model: ox && sx && own(ot) >= MIN_TRAIN && own(st) >= MIN_TRAIN ? callFrom(!!spec.odds.ordered, ot, st, ox, sx) : null,
    };
  }
  return { version: EDGE_V2.version, bank, asOf, inputs: v1c.inputs, calls };
}
