// ─────────────────────────────────────────────────────────────────────────────
// Taylor rule corner (no AI): what the standard published rules prescribe for each bank, month by month since 2000,
// from published inputs only. Rebuilt Dec 2026 at the owner's request; it replaced fixed assumptions (r* = 2%,
// a fixed natural unemployment rate, unemployment used as the output gap without Okun's factor, a "Yellen rule"
// with the wrong inflation response) and a static regression that duplicated the Empirical Policy Corner.
//
//   Taylor (1993)        i = r* + π + 0.5·(π − 2) + 0.5·gap
//   Balanced approach    i = r* + π + 0.5·(π − 2) + 1.0·gap          (Yellen 2012)
//   First difference     i = i(3 months before) + 0.5·(π − 2) + 0.5·(gap − gap a year before)   (Orphanides 2003)
//
// π: Fed core PCE, ECB HICP, year on year, one month late (as published by the month end). r* and the output gap:
// Holston–Laubach–Williams (New York Fed), one quarter late, the latest estimate carried forward. The rate is the
// overnight rate the rules prescribe (Fed: effective funds rate; ECB: EONIA, €STR from October 2019), monthly average.
// These are today's estimates of r* and the gap, not those known at the time (Orphanides 2001): the history shows
// how the rules read now, not what they said then.
// ─────────────────────────────────────────────────────────────────────────────

import { monthRange, type Bank, type Obs } from './reaction-function.ts';
import type { HlwPoint } from './hlw.ts';

export const TARGET = 2;
export const TAYLOR_FROM = '2000-01';
/** Overnight rate below this is the lower bound (both banks). */
export const FLOOR = 0.3;

export interface TaylorData {
  rate: Obs[];       // overnight rate, daily or monthly; averaged by month
  inflation: Obs[];  // Fed: core PCE price index (level); ECB: HICP, % year on year
  hlw: HlwPoint[];
  market: Obs[];     // 2-year rate: the direction record's comparison
}

export const TAYLOR_SETTINGS: Record<Bank, { inflationIsIndex: boolean; rateLabel: string; inflationLabel: string; marketLabel: string; economy: string }> = {
  FED: { inflationIsIndex: true, rateLabel: 'Effective fed funds rate, monthly average', inflationLabel: 'Core PCE inflation, year on year',
    marketLabel: '2-year Treasury', economy: 'US' },
  ECB: { inflationIsIndex: false, rateLabel: 'Overnight rate (EONIA; €STR from Oct 2019), monthly average', inflationLabel: 'HICP inflation, year on year',
    marketLabel: '2-year AAA euro government', economy: 'euro area' },
};

export interface TaylorRow {
  month: string; rate: number; infl: number; rstar: number; gap: number; hlwQuarter: string;
  /** Output gap a year earlier (first-difference rule). */
  gapYearBefore: number | null;
  /** Rate three months earlier (first-difference rule). */
  rateBefore: number | null;
  market: number | null;
}

const ym = (d: string) => d.slice(0, 7);
const quarterOf = (m: string) => { const [y, mo] = m.split('-').map(Number); return `${y}Q${Math.ceil(mo / 3)}`; };
const quarterStart = (m: string) => { const [y, mo] = m.split('-').map(Number); return `${y}-${String(3 * Math.floor((mo - 1) / 3) + 1).padStart(2, '0')}`; };

export function monthlyMean(obs: Obs[]): Map<string, number> {
  const s = new Map<string, [number, number]>();
  for (const o of obs) { const k = ym(o.date), v = s.get(k) ?? [0, 0]; v[0] += o.value; v[1]++; s.set(k, v); }
  return new Map([...s].map(([k, [sum, n]]) => [k, sum / n]));
}

/** The HLW estimate known in a month: the latest quarter that ended before the month's quarter began. */
export function hlwKnownIn(hlw: HlwPoint[], month: string): HlwPoint | null {
  const qs = quarterStart(month);
  let hit: HlwPoint | null = null;
  for (const p of hlw) if (p.start < qs) hit = p;
  return hit;
}

/** One row per month with everything known at its end; months missing an input are left out. */
export function buildTaylorPanel(bank: Bank, d: TaylorData): TaylorRow[] {
  const s = TAYLOR_SETTINGS[bank];
  const rate = monthlyMean(d.rate);
  const last = [...rate.keys()].sort().pop();
  if (!last || !d.hlw.length) return [];
  const months = monthRange('1998-01', last);
  const raw = monthlyMean(d.inflation);
  const infl = new Map<string, number>();
  months.forEach((k, i) => {
    if (s.inflationIsIndex) { if (i >= 12 && raw.has(k) && raw.has(months[i - 12])) infl.set(k, (raw.get(k)! / raw.get(months[i - 12])! - 1) * 100); }
    else if (raw.has(k)) infl.set(k, raw.get(k)!);
  });
  const mkt = monthlyMean(d.market);
  const rows: TaylorRow[] = [];
  months.forEach((k, i) => {
    const r = rate.get(k), p = i >= 1 ? infl.get(months[i - 1]) : undefined, h = hlwKnownIn(d.hlw, k);
    if (r == null || p == null || !h) return;
    const h0 = i >= 12 ? hlwKnownIn(d.hlw, months[i - 12]) : null;
    rows.push({
      month: k, rate: r, infl: p, rstar: h.rstar, gap: h.gap, hlwQuarter: quarterOf(h.start),
      gapYearBefore: h0 ? h0.gap : null, rateBefore: i >= 3 ? rate.get(months[i - 3]) ?? null : null,
      market: mkt.has(k) ? mkt.get(k)! : null,
    });
  });
  return rows;
}

export type RuleId = 'taylor' | 'balanced' | 'first_difference' | 'taylor_fixed';

export const RULES: { id: RuleId; name: string; formula: string; source: string; f: (r: TaylorRow) => number | null }[] = [
  { id: 'taylor', name: 'Taylor rule', formula: 'r* + π + 0.5·(π − 2) + 0.5·gap', source: 'Taylor (1993)',
    f: r => r.rstar + r.infl + 0.5 * (r.infl - TARGET) + 0.5 * r.gap },
  { id: 'balanced', name: 'Balanced approach', formula: 'r* + π + 0.5·(π − 2) + 1.0·gap', source: 'Yellen (2012)',
    f: r => r.rstar + r.infl + 0.5 * (r.infl - TARGET) + 1.0 * r.gap },
  { id: 'first_difference', name: 'First difference', formula: 'rate 3 months before + 0.5·(π − 2) + 0.5·(gap − gap a year before)', source: 'Orphanides (2003)',
    f: r => (r.rateBefore == null || r.gapYearBefore == null ? null : r.rateBefore + 0.5 * (r.infl - TARGET) + 0.5 * (r.gap - r.gapYearBefore)) },
  { id: 'taylor_fixed', name: 'Taylor rule, r* fixed at 2%', formula: '2 + π + 0.5·(π − 2) + 0.5·gap', source: 'Taylor’s original neutral rate',
    f: r => 2 + r.infl + 0.5 * (r.infl - TARGET) + 0.5 * r.gap },
];

export interface RuleFit { n: number; mean_gap: number; rmse: number; from: string | null }
export interface RuleDirection { moves: number; right: number; market_right: number; n: number; from: string | null }

const round = (v: number, d = 2) => Math.round(v * 10 ** d) / 10 ** d;

/**
 * How each rule lines up with what the bank did, from TAYLOR_FROM, months off the lower bound: the average and
 * root-mean-square distance (rule minus rate); and, for every 6-month move of 25bp or more, whether the side of the
 * rate the rule was on called its direction, against market pricing (2-year rate minus the rate).
 */
export function ruleRecord(rows: TaylorRow[], f: (r: TaylorRow) => number | null, from = TAYLOR_FROM): { fit: RuleFit; direction: RuleDirection } {
  let n = 0, sum = 0, sq = 0, first: string | null = null;
  let moves = 0, right = 0, mright = 0, n6 = 0, first6: string | null = null;
  const at = new Map(rows.map((r, i) => [r.month, i]));
  for (const r of rows) {
    if (r.month < from || r.rate < FLOOR) continue;
    const v = f(r);
    if (v == null) continue;
    n++; sum += v - r.rate; sq += (v - r.rate) ** 2; first ??= r.month;
    const later = rows[at.get(r.month)! + 6];
    if (later && monthRange(r.month, later.month).length === 7 && r.market != null) {
      n6++; first6 ??= r.month;
      const change = later.rate - r.rate;
      if (Math.abs(change) >= 0.25) {
        moves++;
        if (Math.sign(v - r.rate) === Math.sign(change)) right++;
        if (Math.sign(r.market - r.rate) === Math.sign(change)) mright++;
      }
    }
  }
  return {
    fit: { n, mean_gap: n ? round(sum / n) : NaN, rmse: n ? round(Math.sqrt(sq / n)) : NaN, from: first },
    direction: { moves, right, market_right: mright, n: n6, from: first6 },
  };
}

export interface TaylorRuleReading {
  id: RuleId; name: string; formula: string; source: string;
  prescription: number | null; gap_bp: number | null;
  fit: RuleFit; direction: RuleDirection;
}

export interface TaylorResult {
  bank: Bank;
  as_of: string;
  actual_rate: number;
  at_floor: boolean;
  inputs: { inflation: number; inflation_month: string; rstar: number; output_gap: number; hlw_quarter: string };
  rules: TaylorRuleReading[];
  /** Highest minus lowest prescription of the three rules with today's r* (bp). */
  spread_bp: number | null;
  series: ({ month: string; actual: number } & Partial<Record<RuleId, number | null>>)[];
  labels: { rate: string; inflation: string; market: string; economy: string };
}

const prevMonth = (m: string) => { const [y, mo] = m.split('-').map(Number); return mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, '0')}`; };

export function taylorRules(bank: Bank, d: TaylorData): TaylorResult {
  const rows = buildTaylorPanel(bank, d);
  if (rows.length < 24) throw new Error(`${bank}: only ${rows.length} months with all inputs`);
  const now = rows[rows.length - 1];
  const readings: TaylorRuleReading[] = RULES.map(rule => {
    const v = rule.f(now);
    return { id: rule.id, name: rule.name, formula: rule.formula, source: rule.source,
      prescription: v == null ? null : round(v), gap_bp: v == null ? null : Math.round((v - now.rate) * 100), ...ruleRecord(rows, rule.f) };
  });
  const main = readings.filter(r => r.id !== 'taylor_fixed' && r.prescription != null).map(r => r.prescription!);
  const s = TAYLOR_SETTINGS[bank];
  return {
    bank, as_of: now.month, actual_rate: round(now.rate), at_floor: now.rate < FLOOR,
    inputs: { inflation: round(now.infl), inflation_month: prevMonth(now.month), rstar: round(now.rstar), output_gap: round(now.gap), hlw_quarter: now.hlwQuarter },
    rules: readings,
    spread_bp: main.length ? Math.round((Math.max(...main) - Math.min(...main)) * 100) : null,
    series: rows.filter(r => r.month >= TAYLOR_FROM).map(r => ({
      month: r.month, actual: round(r.rate),
      ...Object.fromEntries(RULES.map(rule => { const v = rule.f(r); return [rule.id, v == null ? null : round(v)]; })),
    })),
    labels: { rate: s.rateLabel, inflation: s.inflationLabel, market: s.marketLabel, economy: s.economy },
  };
}
