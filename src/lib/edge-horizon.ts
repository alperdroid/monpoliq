// ─────────────────────────────────────────────────────────────────────────────
// Edge over market pricing, 3 and 6 months ahead (no AI). For each bank, at every month end since 2017:
//   market   what the curve prices for the policy path, the benchmark to beat: everything we can get, the
//            same for both horizons (not picked by results). Fed: 3- and 6-month bills, 1- and 2-year Treasuries
//            minus the mid of the target range. ECB: AAA curve 3M/6M/1Y/2Y and Euribor 6M/1Y minus the deposit
//            rate. Plus recent rate actions (the published anchor).
//   edge     the market inputs plus the median tone of the Board (Fed Board of Governors / ECB Executive
//            Board, the same people in every year of the history), counted only off the lower bound: at the
//            floor words cannot move rates, and a fit on those years learns noise.
// Two fits each: odds of a net hike / hold / cut over the horizon (logistic), and the expected change in bp
// (ridge). Judged walk-forward from 2019: each month is predicted only from months whose outcome was known.
// Chosen Dec 2026 from ~25 candidates (words, data momentum, credit and stress indices, equities, oil,
// sentiment). Against this benchmark: Fed 3 months better in both 2019–22 and 2023–26 on both measures; Fed
// 6 months sizes moves better in both, calls mixed; ECB better in 2023–26 (at the floor before). How much
// it adds moves with the benchmark's series. Experimental: the record is the test.
// ─────────────────────────────────────────────────────────────────────────────

import { fitDecisionModel, predictDecision } from '@/lib/empirical-model';
import { policyActionAnchor } from '@/lib/scoring-weights';
import { swingVoterMap, valueAt, type Item, type Obs } from '@/lib/edge-signals';
import { policyRateOn } from '@/data/meeting-schedule';
import { brier, actionOf, type Action, type Probs } from '@/lib/track-record';

export type Bank = 'FED' | 'ECB';
export type Horizon = 3 | 6;
export const HORIZONS: Horizon[] = [3, 6];

export interface EdgeRates {
  /** Fed: 3- and 6-month bills, 1- and 2-year Treasuries. */
  fed: { '3M': Obs[]; '6M': Obs[]; '1Y': Obs[]; '2Y': Obs[] };
  /** ECB: AAA curve and Euribor (monthly averages dated at the month end). */
  ecb: { '3M': Obs[]; '6M': Obs[]; '1Y': Obs[]; '2Y': Obs[]; EUR6M: Obs[]; EUR1Y: Obs[] };
}

export const BOARD_INSTITUTION: Record<Bank, string> = { FED: 'Federal Reserve Board', ECB: 'European Central Bank' };
export const HISTORY_START = '2017-03-31';
export const SCORED_FROM = '2019-01-01';
const MIN_TRAIN = 18;

/** Off the lower bound: the Fed's upper bound above 0.25%, the ECB's deposit rate at or above zero. */
export const offFloor = (bank: Bank, date: string) =>
  (bank === 'FED' ? policyRateOn('FED', date) > 0.25 : policyRateOn('ECB', date) >= 0) ? 1 : 0;

const monthEnd = (y: number, m: number) => new Date(Date.UTC(y, m + 1, 0)).toISOString().slice(0, 10);
export function addMonths(date: string, n: number): string {
  const t = new Date(date + 'T00:00:00Z');
  return monthEnd(t.getUTCFullYear(), t.getUTCMonth() + n);
}
export function monthEnds(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addMonths(d, 1)) out.push(d);
  return out;
}

/** The median tone of Board members with communications in the 120 days to `date` (swing-voter map weighting). */
export function boardMedian(items: Item[], bank: Bank, date: string): { value: number | null; member: string | null; n: number } {
  const board = swingVoterMap(items, bank, date).voters
    .filter(v => v.stance != null && v.institution === BOARD_INSTITUTION[bank])
    .sort((a, b) => a.stance! - b.stance!);
  if (!board.length) return { value: null, member: null, n: 0 };
  const mid = Math.floor((board.length - 1) / 2);
  const value = board.length % 2 ? board[mid].stance! : (board[mid].stance! + board[mid + 1].stance!) / 2;
  return { value: Math.round(value * 1000) / 1000, member: board[mid].name, n: board.length };
}

const level = (bank: Bank, date: string) => policyRateOn(bank, date) - (bank === 'FED' ? 0.125 : 0);

/** What the curve prices, as of `date`; null when a series has no value yet. */
export function marketInputs(bank: Bank, H: Horizon, date: string, rates: EdgeRates): number[] | null {
  const p = level(bank, date);
  const spread = (s: Obs[]) => { const v = valueAt(s, date); return v == null ? null : v - p; };
  void H;   // the same benchmark for both horizons
  const series = bank === 'FED' ? [rates.fed['3M'], rates.fed['6M'], rates.fed['1Y'], rates.fed['2Y']]
    : [rates.ecb['3M'], rates.ecb['6M'], rates.ecb['1Y'], rates.ecb['2Y'], rates.ecb.EUR6M, rates.ecb.EUR1Y];
  const x = series.map(spread);
  if (x.some(v => v == null)) return null;
  return [...(x as number[]), policyActionAnchor(bank, new Date(date + 'T23:59:59Z')).score];
}

/** Ridge regression on standardised inputs (unpenalised intercept), solved exactly. */
export function ridge(X: number[][], y: number[], lambda = 1): (x: number[]) => number {
  const n = X.length, k = X[0]?.length ?? 0;
  const mu = Array.from({ length: k }, (_, j) => X.reduce((s, r) => s + r[j], 0) / n);
  const sd = Array.from({ length: k }, (_, j) => Math.sqrt(X.reduce((s, r) => s + (r[j] - mu[j]) ** 2, 0) / n) || 1);
  const Z = X.map(r => r.map((v, j) => (v - mu[j]) / sd[j]));
  const ym = y.reduce((s, v) => s + v, 0) / n;
  const M = Array.from({ length: k }, (_, a) => [
    ...Array.from({ length: k }, (_, b) => Z.reduce((s, r) => s + r[a] * r[b], 0) + (a === b ? lambda : 0)),
    Z.reduce((s, r, i) => s + r[a] * (y[i] - ym), 0),
  ]);
  for (let c = 0; c < k; c++) {
    let p = c;
    for (let r = c + 1; r < k; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = c + 1; r < k; r++) { const f = M[r][c] / M[c][c]; for (let q = c; q <= k; q++) M[r][q] -= f * M[c][q]; }
  }
  const w = new Array(k).fill(0);
  for (let r = k - 1; r >= 0; r--) { let s = M[r][k]; for (let q = r + 1; q < k; q++) s -= M[r][q] * w[q]; w[r] = s / M[r][r]; }
  return x => ym + x.reduce((s, v, j) => s + ((v - mu[j]) / sd[j]) * w[j], 0);
}

export interface MonthInputs {
  date: string;
  board: number;          // Board median tone, 0 when no member spoke
  offFloor: 0 | 1;
  market: Record<Horizon, number[] | null>;
}

export interface HorizonCall { probs: Probs; expectedBp: number }
export interface Score { n: number; brier: number | null; rmseBp: number | null }
export interface HorizonRecord {
  from: string | null;
  market: Score;
  edge: Score;
  periods: { label: string; market: Score; edge: Score }[];
  /** Months where the edge model's call scored better than the market's. */
  edgeBetterMonths: number;
  months: { date: string; outcome: Action; changeBp: number; market: HorizonCall; edge: HorizonCall }[];
}
export interface HorizonView {
  bank: Bank;
  horizon: Horizon;
  asOf: string;
  market: HorizonCall | null;
  edge: HorizonCall | null;
  record: HorizonRecord;
}
export interface BankEdge {
  bank: Bank;
  asOf: string;
  board: { value: number | null; member: string | null; n: number; offFloor: 0 | 1 };
  views: Record<Horizon, HorizonView>;
}

const marketX = (m: MonthInputs, H: Horizon) => m.market[H]!;
const edgeX = (m: MonthInputs, H: Horizon) => [...m.market[H]!, m.board * m.offFloor];
const cls = (pp: number): Action => actionOf(Math.round(pp * 100));

function fitCall(train: { x: number[]; change: number }[], x: number[], bank: Bank): HorizonCall {
  const rows = train.map((t, i) => ({ bank, date: String(i), x: t.x, outcome: cls(t.change) }));
  const probs = predictDecision(fitDecisionModel(rows), x);
  const f = ridge(train.map(t => t.x), train.map(t => t.change));
  return { probs, expectedBp: Math.round(f(x) * 1000) / 10 };
}

const score = (rows: { b: number; se: number }[]): Score => ({
  n: rows.length,
  brier: rows.length ? Math.round(rows.reduce((s, r) => s + r.b, 0) / rows.length * 1000) / 1000 : null,
  rmseBp: rows.length ? Math.round(Math.sqrt(rows.reduce((s, r) => s + r.se, 0) / rows.length) * 1000) / 10 : null,
});

/** One bank, both horizons: walk-forward record and the call as of `today`. */
export function bankEdge(items: Item[], bank: Bank, rates: EdgeRates, today: string): BankEdge {
  // the latest month end on or before today
  const y = +today.slice(0, 4), m0 = +today.slice(5, 7) - 1;
  const lastMonthEnd = monthEnd(y, m0) === today ? today : monthEnd(y, m0 - 1);
  const inputsAt = (date: string): MonthInputs => {
    const b = boardMedian(items, bank, date);
    return {
      date, board: b.value ?? 0, offFloor: offFloor(bank, date) as 0 | 1,
      market: { 3: marketInputs(bank, 3, date, rates), 6: marketInputs(bank, 6, date, rates) },
    };
  };
  const months = monthEnds(HISTORY_START, lastMonthEnd).map(inputsAt);
  const now = inputsAt(today);
  const nowBoard = boardMedian(items, bank, today);
  const change = (d: string, H: Horizon) => policyRateOn(bank, addMonths(d, H)) - policyRateOn(bank, d);

  const view = (H: Horizon): HorizonView => {
    const known = months.filter(m => m.market[H] && addMonths(m.date, H) <= today);
    const scored: { date: string; bm: number; be: number; sm: number; se: number; outcome: Action; changeBp: number; market: HorizonCall; edge: HorizonCall }[] = [];
    for (const m of known) {
      if (m.date < SCORED_FROM) continue;
      const train = known.filter(t => addMonths(t.date, H) <= m.date);
      if (train.length < MIN_TRAIN) continue;
      const ch = change(m.date, H), outcome = cls(ch);
      const mc = fitCall(train.map(t => ({ x: marketX(t, H), change: change(t.date, H) })), marketX(m, H), bank);
      const ec = fitCall(train.map(t => ({ x: edgeX(t, H), change: change(t.date, H) })), edgeX(m, H), bank);
      scored.push({
        date: m.date, outcome, changeBp: Math.round(ch * 100),
        bm: brier(mc.probs, outcome), be: brier(ec.probs, outcome),
        sm: (mc.expectedBp / 100 - ch) ** 2, se: (ec.expectedBp / 100 - ch) ** 2,
        market: mc, edge: ec,
      });
    }
    const part = (a: string, z: string) => scored.filter(r => r.date >= a && r.date <= z);
    const rec = (rows: typeof scored) => ({ market: score(rows.map(r => ({ b: r.bm, se: r.sm }))), edge: score(rows.map(r => ({ b: r.be, se: r.se }))) });
    const train = known.map(t => ({ t, ch: change(t.date, H) }));
    const enough = train.length >= MIN_TRAIN && now.market[H];
    return {
      bank, horizon: H, asOf: today,
      market: enough ? fitCall(train.map(({ t, ch }) => ({ x: marketX(t, H), change: ch })), marketX(now, H), bank) : null,
      edge: enough ? fitCall(train.map(({ t, ch }) => ({ x: edgeX(t, H), change: ch })), edgeX(now, H), bank) : null,
      record: {
        from: scored[0]?.date ?? null,
        ...rec(scored),
        periods: [
          { label: '2019–22', ...rec(part('2019-01-01', '2022-12-31')) },
          { label: `2023–${today.slice(2, 4)}`, ...rec(part('2023-01-01', '9999-12-31')) },
        ],
        edgeBetterMonths: scored.filter(r => r.be < r.bm).length,
        months: scored.map(({ date, outcome, changeBp, market, edge }) => ({ date, outcome, changeBp, market, edge })),
      },
    };
  };
  return {
    bank, asOf: today,
    board: { ...nowBoard, offFloor: now.offFloor },
    views: { 3: view(3), 6: view(6) },
  };
}
