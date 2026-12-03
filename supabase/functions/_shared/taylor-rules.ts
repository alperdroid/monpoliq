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
// The history is shown two ways: with today's estimates of r* and the gap, and from 2016 with the estimates as the
// NY Fed published them at the time (its real-time vintages; Orphanides 2001 on why the two differ).
// ─────────────────────────────────────────────────────────────────────────────

import { monthRange, type Bank, type Obs } from './reaction-function.ts';
import { hlwKnownIn, vintageKnownIn, type HlwPoint, type HlwVintage } from './hlw.ts';

export { hlwKnownIn };

export const TARGET = 2;
export const TAYLOR_FROM = '2000-01';
/** Overnight rate below this is the lower bound (both banks). */
export const FLOOR = 0.3;
/** First month read with the estimates as published at the time (the NY Fed's real-time vintages start in 2015Q4). */
export const REALTIME_FROM = '2016-01';

export interface TaylorData {
  rate: Obs[];       // overnight rate, daily or monthly; averaged by month
  inflation: Obs[];  // Fed: core PCE price index (level); ECB: HICP, % year on year
  hlw: HlwPoint[];
  market: Obs[];     // 2-year rate: the direction record's comparison
  /** The NY Fed's real-time vintages (optional): the rules as they read with the estimates published at the time. */
  vintages?: HlwVintage[];
  /** Other published estimates of r* (optional): the level rules are also read with each, as a range. */
  rstarSources?: RstarSource[];
}

/** A published r* estimate: quarterly (taken one quarter late, like HLW) or dated (known from its date), in real terms. */
export interface RstarSource { label: string; source: string; quarterly?: HlwPoint[]; dated?: Obs[] }

/** The value of an r* source known in a month, with the period it refers to. */
export function rstarKnownIn(src: RstarSource, month: string): { value: number; as_of: string } | null {
  if (src.quarterly) { const h = hlwKnownIn(src.quarterly, month); return h ? { value: h.rstar, as_of: quarterOf(h.start) } : null; }
  const hit = (src.dated ?? []).filter(o => o.date.slice(0, 7) <= month).sort((a, b) => a.date.localeCompare(b.date)).pop();
  return hit ? { value: hit.value, as_of: hit.date.slice(0, 7) } : null;
}

export const TAYLOR_SETTINGS: Record<Bank, { inflationIsIndex: boolean; hlwKey: 'US' | 'EA'; rateLabel: string; inflationLabel: string; marketLabel: string; economy: string }> = {
  FED: { inflationIsIndex: true, hlwKey: 'US', rateLabel: 'Effective fed funds rate, monthly average', inflationLabel: 'Core PCE inflation, year on year',
    marketLabel: '2-year Treasury', economy: 'US' },
  ECB: { inflationIsIndex: false, hlwKey: 'EA', rateLabel: 'Overnight rate (EONIA; €STR from Oct 2019), monthly average', inflationLabel: 'HICP inflation, year on year',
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

export function monthlyMean(obs: Obs[]): Map<string, number> {
  const s = new Map<string, [number, number]>();
  for (const o of obs) { const k = ym(o.date), v = s.get(k) ?? [0, 0]; v[0] += o.value; v[1]++; s.set(k, v); }
  return new Map([...s].map(([k, [sum, n]]) => [k, sum / n]));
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

export interface RuleRecord { fit: RuleFit; direction: RuleDirection }

export interface TaylorRuleReading {
  id: RuleId; name: string; formula: string; source: string;
  prescription: number | null; gap_bp: number | null;
  fit: RuleFit; direction: RuleDirection;
  /** From REALTIME_FROM, on the months with a vintage: as published then, and with today's estimates on the same months. */
  realtime: { published: RuleRecord; today: RuleRecord } | null;
  /** Lowest and highest prescription across the published r* estimates; null for rules that do not use r*. */
  prescription_range: [number, number] | null;
}

export interface TaylorResult {
  bank: Bank;
  as_of: string;
  actual_rate: number;
  at_floor: boolean;
  inputs: { inflation: number; inflation_month: string; rstar: number; output_gap: number; hlw_quarter: string };
  /** The published r* estimates known in the reading's month (HLW first). */
  rstar_estimates: { label: string; source: string; value: number; as_of: string }[];
  rules: TaylorRuleReading[];
  /** Highest minus lowest prescription of the three rules with today's r* (bp). */
  spread_bp: number | null;
  /** Each month's prescriptions with today's estimates (by rule id) and as published then (`<id>_rt`, from 2016). */
  series: ({ month: string; actual: number } & Record<string, number | string | null>)[];
  /** The span read with real-time vintages; null when the vintages could not be loaded. */
  realtime: { from: string; to: string; months: number; vintages: number } | null;
  labels: { rate: string; inflation: string; market: string; economy: string };
}

const prevMonth = (m: string) => { const [y, mo] = m.split('-').map(Number); return mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, '0')}`; };
const yearBefore = (m: string) => `${+m.slice(0, 4) - 1}${m.slice(4)}`;

/** Each month's r* and output gap as published at the time (the vintage known that month), from REALTIME_FROM. */
export function realtimeInputs(rows: TaylorRow[], vintages: HlwVintage[], key: 'US' | 'EA'): Map<string, { rstar: number; gap: number; gapYearBefore: number | null; vintage: string }> {
  const out = new Map<string, { rstar: number; gap: number; gapYearBefore: number | null; vintage: string }>();
  for (const r of rows) {
    if (r.month < REALTIME_FROM) continue;
    const v = vintageKnownIn(vintages, r.month);
    const h = v ? hlwKnownIn(v[key], r.month) : null;
    if (!v || !h) continue;
    // the change in the gap as the same vintage saw it (first-difference rule)
    out.set(r.month, { rstar: h.rstar, gap: h.gap, gapYearBefore: hlwKnownIn(v[key], yearBefore(r.month))?.gap ?? null, vintage: v.quarter });
  }
  return out;
}

export function taylorRules(bank: Bank, d: TaylorData): TaylorResult {
  const rows = buildTaylorPanel(bank, d);
  if (rows.length < 24) throw new Error(`${bank}: only ${rows.length} months with all inputs`);
  const now = rows[rows.length - 1];
  const s = TAYLOR_SETTINGS[bank];
  const rt = d.vintages?.length ? realtimeInputs(rows, d.vintages, s.hlwKey) : new Map();
  const asPublished = (r: TaylorRow): TaylorRow | null => { const x = rt.get(r.month); return x ? { ...r, rstar: x.rstar, gap: x.gap, gapYearBefore: x.gapYearBefore } : null; };
  const estimates = [
    { label: 'Holston–Laubach–Williams', source: 'New York Fed', value: round(now.rstar), as_of: now.hlwQuarter },
    ...(d.rstarSources ?? []).flatMap(src => { const k = rstarKnownIn(src, now.month); return k ? [{ label: src.label, source: src.source, value: round(k.value), as_of: k.as_of }] : []; }),
  ];
  const readings: TaylorRuleReading[] = RULES.map(rule => {
    const v = rule.f(now);
    const across = estimates.map(e => rule.f({ ...now, rstar: e.value })).filter((x): x is number => x != null);
    const range: [number, number] | null = across.length > 1 && Math.max(...across) - Math.min(...across) > 1e-9 ? [round(Math.min(...across)), round(Math.max(...across))] : null;
    const published = (r: TaylorRow) => { const x = asPublished(r); return x ? rule.f(x) : null; };
    return { id: rule.id, name: rule.name, formula: rule.formula, source: rule.source,
      prescription: v == null ? null : round(v), gap_bp: v == null ? null : Math.round((v - now.rate) * 100), ...ruleRecord(rows, rule.f),
      realtime: rt.size ? { published: ruleRecord(rows, published, REALTIME_FROM), today: ruleRecord(rows, r => (rt.has(r.month) ? rule.f(r) : null), REALTIME_FROM) } : null,
      prescription_range: range };
  });
  const main = readings.filter(r => r.id !== 'taylor_fixed' && r.prescription != null).map(r => r.prescription!);
  const rtMonths = [...rt.keys()].sort();
  return {
    bank, as_of: now.month, actual_rate: round(now.rate), at_floor: now.rate < FLOOR,
    inputs: { inflation: round(now.infl), inflation_month: prevMonth(now.month), rstar: round(now.rstar), output_gap: round(now.gap), hlw_quarter: now.hlwQuarter },
    rstar_estimates: estimates,
    rules: readings,
    spread_bp: main.length ? Math.round((Math.max(...main) - Math.min(...main)) * 100) : null,
    series: rows.filter(r => r.month >= TAYLOR_FROM).map(r => {
      const x = asPublished(r);
      return {
        month: r.month, actual: round(r.rate),
        ...Object.fromEntries(RULES.map(rule => { const v = rule.f(r); return [rule.id, v == null ? null : round(v)]; })),
        ...(x ? Object.fromEntries(RULES.map(rule => { const v = rule.f(x); return [`${rule.id}_rt`, v == null ? null : round(v)]; })) : {}),
      };
    }),
    realtime: rtMonths.length ? { from: rtMonths[0], to: rtMonths[rtMonths.length - 1], months: rtMonths.length, vintages: new Set([...rt.values()].map(x => x.vintage)).size } : null,
    labels: { rate: s.rateLabel, inflation: s.inflationLabel, market: s.marketLabel, economy: s.economy },
  };
}
