// Client mirror of supabase/functions/_shared/scoring-weights.ts — keep in sync.
// Layer 3 normalization: dynamic time-decay × contextual document tier ×
// statistical reliability weight.

import { POLICY_CALENDAR } from '@/data/meeting-schedule';

export interface WeightableItem {
  bank: string;
  source: string;
  item_date: string;
  title: string;
  is_statistical: boolean;
  net_score: number;
  label?: string;
  stat_weight?: number;
  /** Data series name (statistical items), e.g. 'CPI YoY'. */
  stat_metric?: string | null;
  /** Layer 1 tags (relevance: policy | macro-adjacent | operational). */
  policy_dimensions?: Record<string, unknown> | null;
  /** Layer 1 relevance when read as its own column (policy_dimensions->>relevance). */
  relevance?: string | null;
}

/** Layer 1's relevance tag: a `relevance` column selected on its own (backend reads), else policy_dimensions.relevance. */
const relevanceOf = (i: WeightableItem) => i.relevance ?? (i.policy_dimensions?.relevance as string | null | undefined) ?? null;
/**
 * Communications that count in the index. Macro-adjacent ones (structural, financial-stability, research: e.g. a
 * speech on competitiveness the frozen scorer reads as dovish for its words on investment) are left out, owner's
 * decision Dec 2026: walk-forward from 2018 the fitted model on the index went 0.345 → 0.334 Brier, better in 2018–22
 * and 2023–26 and for both banks. Operational items are already out (scored 0). Sources that are not rate-setters are
 * out too (NOT_RATE_SETTERS: the ECB blog, written mostly by staff economists; the ECB history backfill never stored it,
 * so the index's history was already without it; owner, Dec 2026). Applied in commsWindow, weightedAggregate and
 * blendedAggregate so every reader of the index agrees.
 */
export const NOT_RATE_SETTERS = ['ECB Blog'];
export const countsInIndex = (i: WeightableItem) => relevanceOf(i) !== 'macro-adjacent' && !NOT_RATE_SETTERS.includes(i.source)
  && (i.is_statistical || !macroTitle(i.title || ''));

// Title rule T2 (owner, Dec 2026): a communication whose title names financial stability, credit, bank lending, housing,
// fiscal policy, debt, tariffs, trade or energy prices and no policy or operational subject leaves the index, whatever its
// body says. Walk-forward 2018–2026: our model 0.3221 → 0.3209 Brier, better in both periods, t −2.06. A copy of
// titleNamesMacroSubject and its patterns in supabase/functions/_shared/relevance-filter.ts (Layer 1's lists; kept equal
// by src/test/index-relevance.test.ts). Applied here, not to the stored tag: the frozen edge models read the tags as before.
export const TITLE_MACRO = /financial stability|credit|bank lending|housing market|fiscal|debt|tariff|trade|energy pric/i;
export const TITLE_POLICY = [
  /monetary policy|policy (stance|decision|statement|rate)|interest rate|rate (cut|hike|path|decision)/i,
  /inflation|disinflation|price stability|hicp|cpi|pce|wage growth/i,
  /fomc|governing council|deposit facility|federal funds|refinancing operation/i,
  /minutes|account of the monetary policy|press conference|projections|forecast/i,
  /forward guidance|restrictive|accommodative|neutral rate|r-?star|data-?dependent/i,
  /labour market|labor market|unemployment|recession|growth outlook|output gap/i,
  /quantitative (easing|tightening)|asset purchase|app |pepp|balance sheet reduction/i,
];
export const TITLE_OPERATIONAL = [
  /digital euro|digital dollar|central bank digital/i,
  /payment(s)? system|target2|t2s|tips|instant payment|sepa|fedwire|fednow|check clearing/i,
  /banknote|coin|counterfeit|currency circulation|cash cycle/i,
  /supervis|ssm |single supervisory|prudential|resolution (board|planning)|stress test methodolog/i,
  /appoint|nominat|resign|retire|obituar|in memoriam|award|prize|honou?r/i,
  /call for papers|conference (announcement|programme)|vacanc|recruitment|internship/i,
  /working paper series|occasional paper|technical note|methodolog(y|ical) (note|change)/i,
  /website|newsletter|podcast episode announcement|social media/i,
  /enforcement action|consent order|civil money penalty|banking application/i,
  /financial literacy|school competition|museum|open day|anniversar/i,
  /statistical (release calendar|revision policy)|data dictionary|reporting requirement/i,
];
const titleBody = (t: string) =>
  /^[^:]{3,60}:\s+/.test(t) ? t.replace(/^[^:]{3,60}:\s+/, '') : /^[A-Z][\p{L}'-]+,\s+/u.test(t) ? t.replace(/^[A-Z][\p{L}'-]+,\s+/u, '') : t;
export function titleNamesMacroSubject(title: string): boolean {
  const t = titleBody(title || '');
  return TITLE_MACRO.test(t) && !TITLE_POLICY.some(p => p.test(t)) && !TITLE_OPERATIONAL.some(p => p.test(t));
}
const macroTitleSeen = new Map<string, boolean>();
function macroTitle(title: string): boolean {
  let v = macroTitleSeen.get(title);
  if (v === undefined) {
    if (macroTitleSeen.size > 50000) macroTitleSeen.clear();
    v = titleNamesMacroSubject(title);
    macroTitleSeen.set(title, v);
  }
  return v;
}

const DAY = 86400000;
const daysBetween = (a: Date, b: Date) => (a.getTime() - b.getTime()) / DAY;

/** Half-life shortens near a decision and resets right after one. */
export function dynamicHalfLife(bank: string, now: Date = new Date()): number {
  const dates = POLICY_CALENDAR
    .filter(m => m.bank === bank.toUpperCase())
    .map(m => new Date(m.date + 'T00:00:00Z'));

  if (!dates.length) return 21;
  let toNext = Infinity;
  let sinceLast = Infinity;
  for (const d of dates) {
    const delta = daysBetween(d, now);
    if (delta >= 0) toNext = Math.min(toNext, delta);
    else sinceLast = Math.min(sinceLast, -delta);
  }
  if (toNext <= 5) return 7;
  if (toNext <= 14) return 10;
  if (sinceLast <= 5) return 8;
  return 21;
}

export function decayWeight(itemDate: string, halfLifeDays: number, now: Date = new Date()): number {
  const age = Math.max(0, daysBetween(now, new Date(itemDate + 'T00:00:00Z')));
  return Math.max(0.01, Math.pow(0.5, age / halfLifeDays));
}

export type Tier = 1 | 2 | 3 | 4;

export const TIER_LABEL: Record<Tier, string> = {
  1: 'Binding policy signal',
  2: 'Deliberation record',
  3: 'Individual commentary',
  4: 'Operational / non-monetary',
};

const TIER_MULTIPLIER: Record<Tier, number> = { 1: 1.0, 2: 0.7, 3: 0.4, 4: 0.1 };

const TIER_1 = /monetary policy (statement|decision)|policy decision|fomc statement|press conf|rate decision|combined monetary policy|introductory statement|summary of economic projections|fomc sep/i;
const TIER_2 = /minutes|account|testimony|semiannual|monetary policy report/i;
const TIER_3 = /speech|remarks|keynote|lecture|interview|media|blog|podcast|panel|op-?ed/i;
const TIER_4 = /digital euro|payment|target2|t2s|banknote|supervis|ssm|resolution|balance sheet|financial stability review|annual report|appointment|obituar|award|conference announcement|call for papers|vacanc/i;

export function documentTier(source: string, title: string): Tier {
  const t = `${source} ${title}`;
  if (TIER_4.test(t)) return 4;
  if (TIER_1.test(t)) return 1;
  if (TIER_2.test(t)) return 2;
  if (TIER_3.test(t)) return 3;
  return 3;
}

export function tierMultiplier(source: string, title: string): number {
  return TIER_MULTIPLIER[documentTier(source, title)];
}

/** The SEP counts as two statements (owner, Dec 2026, with its dot-heavier score; mirrors the backend file). */
export const SEP_WEIGHT = 2;
const SEP_DOC = /fomc sep|summary of economic projections/i;

/** A communication's document weight: its tier's multiplier, ×SEP_WEIGHT for the SEP. */
export function documentWeight(source: string, title: string): number {
  return tierMultiplier(source, title) * (SEP_DOC.test(`${source} ${title}`) ? SEP_WEIGHT : 1);
}

export function itemWeight(it: WeightableItem, halfLifeDays: number, now: Date = new Date()): number {
  const decay = decayWeight(it.item_date, halfLifeDays, now);
  if (it.is_statistical) {
    const w = it.stat_weight && it.stat_weight > 0 ? Math.min(3, it.stat_weight) / 2 : 0.5;
    return decay * w;
  }
  return decay * documentWeight(it.source || '', it.title || '');
}

export function sentimentLabel(avg: number): string {
  if (avg <= -0.5) return 'STRONGLY DOVISH';
  if (avg < -0.1) return 'DOVISH';
  if (avg >= 0.5) return 'STRONGLY HAWKISH';
  if (avg > 0.1) return 'HAWKISH';
  return 'NEUTRAL';
}

export interface Aggregate {
  avg: number;
  n: number;
  dist: Record<string, number>;
  sentiment: string;
  half_life_days: number;
}

const CHAIR_NAMES = /powell|warsh|lagarde|chair|president|jefferson|de guindos|vuj[cč]i[cć]/i;

function speakerOf(title: string): string | null {
  const t = (title || '').trim();
  const colon = t.indexOf(':');
  if (colon > 1 && colon < 60) {
    const head = t.slice(0, colon);
    if (/\b(the|and|for|report|statement|minutes|account|update|review)\b/i.test(head)) return null;
    const first = head.split(/,|&| and /i)[0].trim();
    if (first.length >= 3 && first.length <= 40) return first.toLowerCase().replace(/\s+/g, ' ');
  }
  const m = t.match(/^([\p{L}][\p{L}.'-]+),\s/u);
  if (m) return m[1].toLowerCase();
  return null;
}

/** No single non-chair speaker may exceed 10% of the aggregate's total weight. */
export const MAX_SPEAKER_SHARE = 0.10;

export function capSpeakerWeights(items: WeightableItem[], weights: number[]): number[] {
  const w = [...weights];
  const groups = new Map<string, number[]>();
  items.forEach((it, i) => {
    if (it.is_statistical) return;
    const sp = speakerOf(it.title);
    if (!sp || CHAIR_NAMES.test(sp)) return;
    if (!groups.has(sp)) groups.set(sp, []);
    groups.get(sp)!.push(i);
  });
  if (!groups.size) return w;
  for (let pass = 0; pass < 5; pass++) {
    const total = w.reduce((s, v) => s + v, 0);
    if (total <= 0) break;
    let changed = false;
    for (const idxs of groups.values()) {
      const sum = idxs.reduce((s, i) => s + w[i], 0);
      const cap = MAX_SPEAKER_SHARE * total;
      if (sum > cap + 1e-9) {
        const f = cap / sum;
        for (const i of idxs) w[i] *= f;
        changed = true;
      }
    }
    if (!changed) break;
  }
  return w;
}

export function weightedAggregate(sub: WeightableItem[], bank?: string, now: Date = new Date()): Aggregate {
  const scored = sub.filter(i => Math.abs(i.net_score) > 0.001 && countsInIndex(i));
  const inferredBank = bank || scored[0]?.bank || 'FED';
  const halfLife = dynamicHalfLife(inferredBank, now);
  if (!scored.length) return { avg: 0, n: 0, dist: {}, sentiment: 'NEUTRAL', half_life_days: halfLife };
  const weights = capSpeakerWeights(scored, scored.map(it => itemWeight(it, halfLife, now)));
  let num = 0;
  let den = 0;
  const dist: Record<string, number> = {};
  scored.forEach((it, i) => {
    const w = weights[i];
    num += it.net_score * w;
    den += w;
    const lb = it.label || (it.net_score > 0.1 ? 'hawkish' : it.net_score < -0.1 ? 'dovish' : 'neutral');
    dist[lb] = (dist[lb] || 0) + 1;
  });
  const avg = den > 0 ? Math.round((num / den) * 1000) / 1000 : 0;
  return { avg, n: scored.length, dist, sentiment: sentimentLabel(avg), half_life_days: halfLife };
}

// ── The data channel ──
// Economic releases only: market prices (the FRED breakeven and curve-spread series) are not data
// about the economy, and the app compares tone with market pricing separately. Each series counts once,
// at its latest print in the window: a monthly CPI print is the current information until the next one,
// and daily or weekly series would otherwise outvote it by sheer count. Weighted by the series'
// importance (stat_weight), with no recency decay inside the window.
export const MARKET_SERIES = ['5Y Breakeven Inflation', '10Y-2Y Spread'];

/** One key per data series (surveys, and items without a metric, are their own series). */
export function dataSeriesKey(i: WeightableItem): string {
  return i.stat_metric && i.stat_metric !== 'Survey' ? `${i.bank}|${i.stat_metric}` : `${i.bank}|${i.source}|${i.title}`;
}

/** The latest scored print of each economic series among `items` (market series left out). */
export function latestDataPrints<T extends WeightableItem>(items: T[]): T[] {
  const latest = new Map<string, T>();
  for (const i of items) {
    if (!i.is_statistical || Math.abs(i.net_score) <= 0.001) continue;
    if (i.stat_metric && MARKET_SERIES.includes(i.stat_metric)) continue;
    const k = dataSeriesKey(i);
    const prev = latest.get(k);
    if (!prev || i.item_date > prev.item_date) latest.set(k, i);
  }
  return [...latest.values()];
}

/** A data series' importance, as in itemWeight but without decay. */
export const statWeight = (i: WeightableItem) => (i.stat_weight && i.stat_weight > 0 ? Math.min(3, i.stat_weight) / 2 : 0.5);

export function statsAggregate(sub: WeightableItem[], bank?: string, now: Date = new Date()): Aggregate {
  const prints = latestDataPrints(sub);
  const halfLife = dynamicHalfLife(bank || prints[0]?.bank || 'FED', now);
  if (!prints.length) return { avg: 0, n: 0, dist: {}, sentiment: 'NEUTRAL', half_life_days: halfLife };
  let num = 0, den = 0;
  const dist: Record<string, number> = {};
  for (const it of prints) {
    const w = statWeight(it);
    num += it.net_score * w;
    den += w;
    const lb = it.label || (it.net_score > 0.1 ? 'hawkish' : it.net_score < -0.1 ? 'dovish' : 'neutral');
    dist[lb] = (dist[lb] || 0) + 1;
  }
  const avg = den > 0 ? Math.round((num / den) * 1000) / 1000 : 0;
  return { avg, n: prints.length, dist, sentiment: sentimentLabel(avg), half_life_days: halfLife };
}

// ── Layer 4: Aggregate = α·S_text + (1−α)·S_stats (mirrors the edge function) ──
/** Decision date of the bank's most recent policy meeting, or null. */
export function lastMeetingDate(bank: string, now: Date = new Date()): string | null {
  const past = POLICY_CALENDAR
    .filter(m => m.bank === bank.toUpperCase() && m.date <= now.toISOString().split('T')[0])
    .map(m => m.date)
    .sort();
  return past.length ? past[past.length - 1] : null;
}

/**
 * Communication window for a bank: the rolling N days, PLUS every Tier-1
 * binding policy document published on or after the last decision. A rolling
 * window alone can drop the standing policy signal (e.g. a hike two months ago)
 * while keeping weeks of speeches, which mis-times the stance.
 */
export function commsWindow<T extends WeightableItem>(
  items: T[],
  bank: string,
  days: number,
  now: Date = new Date(),
): T[] {
  const cutoff = new Date(now.getTime() - days * DAY).toISOString().split('T')[0];
  const lastMeeting = lastMeetingDate(bank, now);
  return items.filter(i => {
    if (i.bank !== bank.toUpperCase() || i.is_statistical || !countsInIndex(i)) return false;
    if (i.item_date >= cutoff) return true;
    return !!lastMeeting && documentTier(i.source || '', i.title || '') === 1 && i.item_date >= lastMeeting;
  });
}

// ── Realized-action anchor: the stance implied by what the bank actually DID ──
// A 25bp move maps to ±0.45 on the stance scale, recency-weighted over the trailing 180 days (60d half-life) and
// clamped to ±0.70. NOT part of the published index since Dec 2026 (owner's decision: the index is what members say and
// the data, not the rate moves themselves; it was 35% of the headline). Kept only as an input of the frozen edge models
// (edge-v1/v2/v3 put it beside the market curve; changing them would be edge-v4).

/** Published anchor parameters — shown in the UI so the number is reproducible. */
export const ANCHOR_PARAMS = {
  window_days: 180,
  // 60 days since Nov 2026 (was 120): the half-life that predicts the next decision best (src/lib/empirical-model.ts)
  half_life_days: 60,
  score_per_25bp: 0.45,
  clamp: 0.7,
  formula: 'anchor = clamp(Σ (bps/25 × 0.45 × 0.5^(age/60)), ±0.70)',
  calendar: 'src/data/meeting-schedule.ts (verified decision dates)',
} as const;

/** One realized decision and exactly what it contributed to the anchor. */
export interface AnchorAction {
  date: string;
  bps: number;
  age_days: number;
  decay: number;
  contribution: number;
}

export interface PolicyAnchor {
  score: number;
  net_bps: number;
  last: { date: string; bps: number } | null;
  /** Provenance: the decisions used, their weights, and the parameters applied. */
  provenance: {
    params: typeof ANCHOR_PARAMS;
    actions: AnchorAction[];
    raw: number;
    clamped: boolean;
    computed_at: string;
  };
}

export function policyActionAnchor(bank: string, now: Date = new Date()): PolicyAnchor {
  const actions = POLICY_CALENDAR
    .filter(m => m.bank === bank.toUpperCase() && typeof m.bps === 'number')
    .map(m => ({ date: m.date, bps: m.bps as number }));
  let num = 0;
  let netBps = 0;
  let last: { date: string; bps: number } | null = null;
  const used: AnchorAction[] = [];
  for (const a of actions) {
    const age = daysBetween(now, new Date(a.date + 'T00:00:00Z'));
    if (age < 0 || age > ANCHOR_PARAMS.window_days) continue;
    if (!last || a.date > last.date) last = a;
    const decay = Math.pow(0.5, age / ANCHOR_PARAMS.half_life_days);
    const contribution = (a.bps / 25) * ANCHOR_PARAMS.score_per_25bp * decay;
    num += contribution;
    netBps += a.bps;
    used.push({
      date: a.date,
      bps: a.bps,
      age_days: Math.round(age),
      decay: Math.round(decay * 1000) / 1000,
      contribution: Math.round(contribution * 1000) / 1000,
    });
  }
  const clampedScore = Math.max(-ANCHOR_PARAMS.clamp, Math.min(ANCHOR_PARAMS.clamp, num));
  return {
    score: Math.round(clampedScore * 1000) / 1000,
    net_bps: netBps,
    last,
    provenance: {
      params: ANCHOR_PARAMS,
      actions: used.sort((x, y) => (x.date < y.date ? 1 : -1)),
      raw: Math.round(num * 1000) / 1000,
      clamped: Math.abs(num) > ANCHOR_PARAMS.clamp,
      computed_at: new Date().toISOString(),
    },
  };
}


export interface BlendResult extends Aggregate {

  alpha: number;
  text: { avg: number; n: number };
  stats: { avg: number; n: number };
  /** Text + stats blend: the headline itself since the action anchor left the index (Dec 2026). */
  narrative: number;
  /** How the headline was assembled, for the provenance panel. */
  provenance: {
    formula: string;
    alpha: number;
    comms_avg: number;
    comms_n: number;
    stats_avg: number;
    stats_n: number;
    narrative: number;
    half_life_days: number;
    computed_at: string;
  };

}

function freshestAge(items: WeightableItem[], now: Date): number {
  let best = Infinity;
  for (const i of items) {
    const age = Math.max(0, daysBetween(now, new Date(i.item_date + 'T00:00:00Z')));
    if (age < best) best = age;
  }
  return best;
}

export function dynamicAlpha(
  textItems: WeightableItem[],
  statItems: WeightableItem[],
  bank?: string,
  now: Date = new Date(),
): number {
  if (!textItems.length) return 0;
  if (!statItems.length) return 1;
  const gap = Math.max(-14, Math.min(14, freshestAge(statItems, now) - freshestAge(textItems, now)));
  let alpha = 0.6 + (gap / 14) * 0.2;
  if (bank && dynamicHalfLife(bank, now) <= 10) alpha += 0.05;
  return Math.round(Math.max(0.35, Math.min(0.85, alpha)) * 100) / 100;
}

export function blendedAggregate(all: WeightableItem[], bank?: string, now: Date = new Date()): BlendResult {
  const textItems = all.filter(i => !i.is_statistical && countsInIndex(i));
  const statItems = all.filter(i => i.is_statistical);
  const t = weightedAggregate(textItems, bank, now);
  const s = statsAggregate(statItems, bank, now);
  const alpha = dynamicAlpha(
    textItems.filter(i => Math.abs(i.net_score) > 0.001),
    latestDataPrints(statItems),
    bank,
    now,
  );
  // the headline is what members say and the data; the rate moves themselves are not in it (owner, Dec 2026)
  const narrative = Math.round((alpha * t.avg + (1 - alpha) * s.avg) * 1000) / 1000;
  const avg = narrative;
  const dist: Record<string, number> = { ...t.dist };
  for (const [k, v] of Object.entries(s.dist)) dist[k] = (dist[k] || 0) + v;
  return {
    avg, n: t.n + s.n, dist, sentiment: sentimentLabel(avg), half_life_days: t.half_life_days,
    alpha, narrative,
    text: { avg: t.avg, n: t.n }, stats: { avg: s.avg, n: s.n },
    provenance: {
      formula: 'headline = α·comms + (1-α)·stats',
      alpha,
      comms_avg: t.avg, comms_n: t.n,
      stats_avg: s.avg, stats_n: s.n,
      narrative,
      half_life_days: t.half_life_days,
      computed_at: new Date().toISOString(),
    },
  };

}

export const COMMS_WINDOW_DAYS = 45;
export const STATS_WINDOW_DAYS = 60;

/** Headline (avg), comms-only (text.avg) and stats-only (stats.avg): the Dashboard's published index. */
export function publishedIndex(items: WeightableItem[], bank: string, now: Date = new Date()): BlendResult {
  const statCut = new Date(now.getTime() - STATS_WINDOW_DAYS * DAY).toISOString().split('T')[0];
  const comms = commsWindow(items, bank, COMMS_WINDOW_DAYS, now);
  const stats = items.filter(i => i.bank === bank.toUpperCase() && i.is_statistical && i.item_date >= statCut);
  return blendedAggregate([...comms, ...stats], bank, now);
}
