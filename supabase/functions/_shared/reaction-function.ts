// ─────────────────────────────────────────────────────────────────────────────
// Empirical policy reaction functions (Empirical Policy Corner; no AI). Re-estimated from published data on each
// refresh, so nothing here is a pasted coefficient.
//
//   i(t+1) = c + ρ·i(t) + a·inflation gap(t) + b·slack(t) + e        (monthly, end of month)
//
// the inertial rule of Clarida, Galí and Gertler (2000): the bank moves part of the way each month towards the rate
// its past behaviour implies for current inflation and slack, the "desired rate" i* = (c + a·π + b·slack)/(1 − ρ).
// Only what was published by the end of month t is used (inflation one month late; euro-area unemployment two months
// late). Months at the lower bound are left out of the fit: there the rate cannot follow the rule down.
//
// Chosen Dec 2026 from three nested specifications fixed in advance, judged walk-forward from 2005: the macro rule;
// + financial stress (NFCI / CISS); + market pricing (2-year rate minus policy rate). Stress made the long-run
// responses unstable and the record worse; market pricing helped the one-month forecast but left no meaningful rule
// (smoothing above 1). As a forecaster the rule barely beats "no change" a month ahead, and over six months market
// pricing calls the direction better (Fed: market 88 vs rule 65 of 103 moves, Dec 2026): it is a benchmark of the bank's own past behaviour.
// ─────────────────────────────────────────────────────────────────────────────

import { hlwKnownIn, type HlwPoint } from './hlw.ts';

export interface Obs { date: string; value: number }
export type Bank = 'FED' | 'ECB';

/** Inputs as published (any frequency; dates YYYY-MM or YYYY-MM-DD). */
export interface RuleData {
  rate: Obs[];        // policy rate (Fed: effective funds rate; ECB: deposit facility rate)
  inflation: Obs[];   // Fed: core PCE price index (level); ECB: HICP, annual % change
  unemployment: Obs[];
  nairu?: Obs[];      // Fed: CBO natural rate (quarterly); ECB: none (its own 10-year average)
  market: Obs[];      // 2-year rate (Fed: Treasury; ECB: AAA euro government): the record's comparison
  /** ECB: the output gap (HLW, New York Fed), used as slack when given; without it the unemployment gap is used. */
  outputGap?: HlwPoint[];
}

// Slack, tested Dec 2026 walk-forward with a rule fixed in advance (adopt only if better on one measure and worse on
// neither, judged from 2016 with the output gap as published at the time, NY Fed real-time vintages): the HLW output gap
// won for the ECB (one-month error 0.118 vs 0.126, direction 23 vs 21 of 30 moves, Apr 2023–Dec 2026; from 2005 with
// today's estimates it was slightly worse, 42 vs 45 of 70) and lost for the Fed (0.254 vs 0.231, 38 vs 39 of 52; on the
// full history it left a neutral rate of −2%), so the Fed keeps the unemployment gap.
export const RULE_SETTINGS: Record<Bank, {
  inflationIsIndex: boolean; inflationLag: number; unemploymentLag: number; floor: (r: number) => boolean;
  useOutputGap: boolean; inflationLabel: string; slackLabel: string; marketLabel: string; rateLabel: string;
}> = {
  FED: { inflationIsIndex: true, inflationLag: 1, unemploymentLag: 1, floor: r => r < 0.3, useOutputGap: false,
    inflationLabel: 'Core PCE inflation, year on year', slackLabel: 'Unemployment gap (CBO natural rate minus unemployment)',
    marketLabel: '2-year Treasury', rateLabel: 'Effective fed funds rate' },
  ECB: { inflationIsIndex: false, inflationLag: 1, unemploymentLag: 2, floor: r => r <= 0, useOutputGap: true,
    inflationLabel: 'HICP inflation, year on year', slackLabel: 'Unemployment gap (10-year average minus unemployment)',
    marketLabel: '2-year AAA euro government', rateLabel: 'Deposit facility rate' },
};

export const OUTPUT_GAP_LABEL = 'Output gap (Holston–Laubach–Williams, New York Fed), one quarter late';
/** Whether this bank's slack is the output gap: its setting says so and the estimates were loaded. */
export const usesOutputGap = (bank: Bank, d: Pick<RuleData, 'outputGap'>) => RULE_SETTINGS[bank].useOutputGap && !!d.outputGap?.length;

export const INFLATION_TARGET = 2;
export const WALK_FORWARD_FROM = '2005-01';
const MIN_TRAIN = 60;

const ym = (d: string) => d.slice(0, 7);

/** The month's last observation (daily or monthly series). */
export function monthlyLast(obs: Obs[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const o of [...obs].sort((a, b) => a.date.localeCompare(b.date))) m.set(ym(o.date), o.value);
  return m;
}

export function monthRange(from: string, to: string): string[] {
  const out: string[] = [];
  let [y, mo] = from.split('-').map(Number);
  for (;;) {
    const k = `${y}-${String(mo).padStart(2, '0')}`;
    if (k > to) return out;
    out.push(k);
    if (++mo > 12) { mo = 1; y++; }
  }
}

const ffill = (m: Map<string, number>, months: string[]) => {
  const o = new Map<string, number>();
  let last: number | undefined;
  for (const k of months) { if (m.has(k)) last = m.get(k); if (last != null) o.set(k, last); }
  return o;
};
/** The value published `lag` months before (what was known at the end of the month). */
const shift = (m: Map<string, number>, months: string[], lag: number) => {
  const o = new Map<string, number>();
  months.forEach((k, i) => { if (i >= lag && m.has(months[i - lag])) o.set(k, m.get(months[i - lag])!); });
  return o;
};

export interface PanelRow { month: string; rate: number; inflGap: number; slack: number; market: number | null; floor: boolean }

/** One row per month with everything known at its end; months missing an input are left out. */
export function buildPanel(bank: Bank, d: RuleData): PanelRow[] {
  const s = RULE_SETTINGS[bank];
  const rate = monthlyLast(d.rate);
  const last = [...rate.keys()].sort().pop();
  if (!last) return [];
  const months = monthRange('1998-01', last);
  let infl = monthlyLast(d.inflation);
  if (s.inflationIsIndex) {
    const lvl = ffill(infl, months), y = new Map<string, number>();
    months.forEach((k, i) => { if (i >= 12 && lvl.has(k) && lvl.has(months[i - 12])) y.set(k, (lvl.get(k)! / lvl.get(months[i - 12])! - 1) * 100); });
    infl = y;
  }
  const inflK = shift(infl, months, s.inflationLag);
  if (usesOutputGap(bank, d)) {
    // slack = the output gap known by the month end (the latest quarter before the month's quarter)
    const mkt = monthlyLast(d.market);
    return months.flatMap(k => {
      const r = rate.get(k), p = inflK.get(k), g = hlwKnownIn(d.outputGap!, k);
      if (r == null || p == null || !g) return [];
      return [{ month: k, rate: r, inflGap: p - INFLATION_TARGET, slack: g.gap,
        market: mkt.has(k) ? Math.round((mkt.get(k)! - r) * 1000) / 1000 : null, floor: s.floor(r) }];
    });
  }
  const u = shift(monthlyLast(d.unemployment), months, s.unemploymentLag);
  let star: Map<string, number>;
  if (d.nairu?.length) star = ffill(monthlyLast(d.nairu), months);
  else {
    // the bank's own 10-year average unemployment (at least 3 years), known at the time
    star = new Map();
    months.forEach((k, i) => {
      const w = months.slice(Math.max(0, i - 119), i + 1).map(x => u.get(x)).filter((v): v is number => v != null);
      if (w.length >= 36 && u.has(k)) star.set(k, w.reduce((a, b) => a + b, 0) / w.length);
    });
  }
  const mkt = monthlyLast(d.market);
  const rows: PanelRow[] = [];
  for (const k of months) {
    const r = rate.get(k), p = inflK.get(k), un = u.get(k), n = star.get(k);
    if (r == null || p == null || un == null || n == null) continue;
    rows.push({ month: k, rate: r, inflGap: p - INFLATION_TARGET, slack: n - un,
      market: mkt.has(k) ? Math.round((mkt.get(k)! - r) * 1000) / 1000 : null, floor: s.floor(r) });
  }
  return rows;
}

/** Least squares by the normal equations (k ≤ 4 columns). */
export function ols(X: number[][], y: number[]): number[] {
  const k = X[0].length;
  const A = Array.from({ length: k }, () => new Array(k + 1).fill(0));
  for (let r = 0; r < X.length; r++) for (let i = 0; i < k; i++) {
    for (let j = 0; j < k; j++) A[i][j] += X[r][i] * X[r][j];
    A[i][k] += X[r][i] * y[r];
  }
  for (let c = 0; c < k; c++) {
    let p = c;
    for (let r = c + 1; r < k; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    if (Math.abs(A[c][c]) < 1e-12) throw new Error('singular design');
    for (let r = 0; r < k; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let q = c; q <= k; q++) A[r][q] -= f * A[c][q]; }
  }
  return A.map((row, i) => row[k] / row[i]);
}

export interface Rule { c: number; rho: number; a: number; b: number; n: number; from: string; to: string }

function invert(M: number[][]): number[][] {
  const m = M.length, A = M.map((r, i) => [...r, ...Array.from({ length: m }, (_, j) => (i === j ? 1 : 0))]);
  for (let c = 0; c < m; c++) {
    let p = c;
    for (let r = c + 1; r < m; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    const d = A[c][c];
    if (Math.abs(d) < 1e-12) throw new Error('singular design');
    for (let j = 0; j < 2 * m; j++) A[c][j] /= d;
    for (let r = 0; r < m; r++) if (r !== c) { const f = A[r][c]; for (let j = 0; j < 2 * m; j++) A[r][j] -= f * A[c][j]; }
  }
  return A.map(r => r.slice(m));
}

/**
 * Newey–West covariance of the coefficients (residuals correlated over `lag` months): how loosely the data pin the
 * rule down. Long-run responses divide by (1 − ρ), which is small, so their ranges are wide.
 */
export function hacCovariance(X: number[][], y: number[], w: number[], lag = 6): number[][] {
  const k = w.length, n = X.length;
  const e = X.map((x, i) => y[i] - x.reduce((s, v, j) => s + v * w[j], 0));
  const XtX = Array.from({ length: k }, (_, a) => Array.from({ length: k }, (_, b) => X.reduce((s, x) => s + x[a] * x[b], 0)));
  const S = Array.from({ length: k }, () => new Array(k).fill(0));
  for (let L = 0; L <= lag; L++) {
    const wt = L === 0 ? 1 : 1 - L / (lag + 1);
    for (let t = L; t < n; t++) for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) {
      const v = e[t] * X[t][a] * e[t - L] * X[t - L][b];
      S[a][b] += L === 0 ? v : wt * (v + e[t] * X[t][b] * e[t - L] * X[t - L][a]);
    }
  }
  const B = invert(XtX);
  return B.map(r => B[0].map((_, j) => r.reduce((s, v, q) => s + v * S[q].reduce((ss, sv, z) => ss + sv * B[z][j], 0), 0)));
}

/** A 90% range for g(coefficients), from its gradient (delta method). */
const range90 = (est: number, grad: number[], V: number[][]): [number, number] => {
  const se = Math.sqrt(Math.max(0, grad.reduce((s, gi, i) => s + gi * grad.reduce((ss, gj, j) => ss + gj * V[i][j], 0), 0)));
  return [est - 1.645 * se, est + 1.645 * se];
};

/** Observations for the fit: month t's rate and inputs, next month's rate; off the lower bound only. */
export function fitRows(panel: PanelRow[]): { month: string; x: number[]; next: number; rate: number }[] {
  const out: { month: string; x: number[]; next: number; rate: number }[] = [];
  for (let i = 0; i + 1 < panel.length; i++) {
    const r = panel[i], nx = panel[i + 1];
    if (r.floor || !consecutive(r.month, nx.month)) continue;
    out.push({ month: r.month, x: [1, r.rate, r.inflGap, r.slack], next: nx.rate, rate: r.rate });
  }
  return out;
}
const consecutive = (a: string, b: string) => monthRange(a, b).length === 2;

export function estimateRule(rows: { month: string; x: number[]; next: number }[]): Rule {
  const [c, rho, a, b] = ols(rows.map(r => r.x), rows.map(r => r.next));
  return { c, rho, a, b, n: rows.length, from: rows[0]?.month ?? '', to: rows[rows.length - 1]?.month ?? '' };
}

/** The rate the rule settles at for these inputs; null when the rule has no steady state (ρ ≥ 1). */
export const desiredRate = (rule: Rule, inflGap: number, slack: number): number | null =>
  rule.rho < 0.995 ? (rule.c + rule.a * inflGap + rule.b * slack) / (1 - rule.rho) : null;
export const nextMonthRate = (rule: Rule, rate: number, inflGap: number, slack: number) =>
  rule.c + rule.rho * rate + rule.a * inflGap + rule.b * slack;

export interface Record1M { rmse: number; rmseNoChange: number; r2VsNoChange: number; n: number; from: string }
export interface Record6M { moves: number; ruleRight: number; marketRight: number; n: number; from: string | null }

/**
 * Walk-forward: each month from WALK_FORWARD_FROM is predicted by a rule fitted only on earlier months (whose next
 * month was known). One month ahead against "no change"; and over six months, whether the rule's gap (desired minus
 * actual) or market pricing (2-year rate minus policy rate) called the direction of each move of 25bp or more.
 */
export function walkForward(panel: PanelRow[], from = WALK_FORWARD_FROM): { oneMonth: Record1M; sixMonth: Record6M } {
  const rows = fitRows(panel);
  const byMonth = new Map(panel.map((p, i) => [p.month, i]));
  let sse = 0, sseN = 0, n = 0;
  let moves = 0, ruleRight = 0, marketRight = 0, n6 = 0;
  let first: string | null = null, first6: string | null = null;
  for (const r of rows) {
    if (r.month < from) continue;
    const train = rows.filter(t => t.month < r.month);
    if (train.length < MIN_TRAIN) continue;
    const rule = estimateRule(train);
    const pred = nextMonthRate(rule, r.rate, r.x[2], r.x[3]);
    sse += (pred - r.next) ** 2; sseN += (r.rate - r.next) ** 2; n++; first ??= r.month;
    const i = byMonth.get(r.month)!, later = panel[i + 6];
    const star = desiredRate(rule, r.x[2], r.x[3]);
    if (later && monthRange(r.month, later.month).length === 7 && star != null && panel[i].market != null) {
      n6++; first6 ??= r.month;
      const change = later.rate - r.rate;
      if (Math.abs(change) >= 0.25) {
        moves++;
        if (Math.sign(star - r.rate) === Math.sign(change)) ruleRight++;
        if (Math.sign(panel[i].market!) === Math.sign(change)) marketRight++;
      }
    }
  }
  const round = (v: number, d = 3) => Math.round(v * 10 ** d) / 10 ** d;
  return {
    oneMonth: { rmse: n ? round(Math.sqrt(sse / n)) : NaN, rmseNoChange: n ? round(Math.sqrt(sseN / n)) : NaN,
      r2VsNoChange: n ? round(1 - sse / sseN) : NaN, n, from: first ?? from },
    sixMonth: { moves, ruleRight, marketRight, n: n6, from: first6 },
  };
}

export interface ReactionResult {
  bank: Bank;
  as_of: string;
  actual_rate: number;
  desired_rate: number | null;
  gap_bp: number | null;
  next_month_rate: number;
  at_floor: boolean;
  rule: { smoothing: number; neutral_rate: number | null; inflation_response: number | null; slack_response: number | null; n: number; from: string; to: string };
  /** 90% ranges (Newey–West, delta method); null without a steady state. */
  ranges: { desired: [number, number] | null; inflation: [number, number] | null; slack: [number, number] | null };
  /** The policy rate lies outside the desired rate's 90% range: a gap the data can tell from zero. */
  gap_clear: boolean;
  inputs: { inflation_gap: number; slack: number; market_spread: number | null };
  contributions: { neutral: number | null; inflation: number | null; slack: number | null };
  labels: { rate: string; inflation: string; slack: string; market: string };
  record: { oneMonth: Record1M; sixMonth: Record6M };
}

/** The current reading and its record, for one bank. */
export function reactionFunction(bank: Bank, d: RuleData): ReactionResult {
  const panel = buildPanel(bank, d);
  const rows = fitRows(panel);
  if (rows.length < MIN_TRAIN) throw new Error(`${bank}: only ${rows.length} months to fit`);
  const rule = estimateRule(rows);
  const now = panel[panel.length - 1];
  const star = desiredRate(rule, now.inflGap, now.slack);
  const V = hacCovariance(rows.map(r => r.x), rows.map(r => r.next), [rule.c, rule.rho, rule.a, rule.b]);
  const g = 1 - rule.rho, steady = star != null;
  const num = rule.c + rule.a * now.inflGap + rule.b * now.slack;
  const rr = (v: [number, number]) => [Math.round(v[0] * 100) / 100, Math.round(v[1] * 100) / 100] as [number, number];
  const ranges = {
    desired: steady ? rr(range90(star!, [1 / g, num / g ** 2, now.inflGap / g, now.slack / g], V)) : null,
    inflation: steady ? rr(range90(rule.a / g, [0, rule.a / g ** 2, 1 / g, 0], V)) : null,
    slack: steady ? rr(range90(rule.b / g, [0, rule.b / g ** 2, 0, 1 / g], V)) : null,
  };
  const lr = (v: number) => (rule.rho < 0.995 ? v / (1 - rule.rho) : null);
  const r2 = (v: number | null, dd = 2) => (v == null ? null : Math.round(v * 10 ** dd) / 10 ** dd);
  const s = RULE_SETTINGS[bank];
  return {
    bank, as_of: now.month, actual_rate: now.rate,
    desired_rate: r2(star), gap_bp: star == null ? null : Math.round((star - now.rate) * 100),
    next_month_rate: r2(nextMonthRate(rule, now.rate, now.inflGap, now.slack))!,
    at_floor: now.floor,
    rule: { smoothing: r2(rule.rho, 3)!, neutral_rate: r2(lr(rule.c)), inflation_response: r2(lr(rule.a)), slack_response: r2(lr(rule.b)),
      n: rule.n, from: rule.from, to: rule.to },
    ranges, gap_clear: !!ranges.desired && (now.rate < ranges.desired[0] || now.rate > ranges.desired[1]),
    inputs: { inflation_gap: r2(now.inflGap)!, slack: r2(now.slack)!, market_spread: now.market },
    contributions: { neutral: r2(lr(rule.c)), inflation: r2(lr(rule.a * now.inflGap)), slack: r2(lr(rule.b * now.slack)) },
    labels: { rate: s.rateLabel, inflation: s.inflationLabel, slack: usesOutputGap(bank, d) ? OUTPUT_GAP_LABEL : s.slackLabel, market: s.marketLabel },
    record: walkForward(panel),
  };
}
