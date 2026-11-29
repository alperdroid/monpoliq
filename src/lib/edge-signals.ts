// ─────────────────────────────────────────────────────────────────────────────
// Edge signals: surprise relative to expectations and who matters for the vote, built on the
// frozen scores (sentiment_items.net_score), the published index (publishedIndex), the verified
// roster and the meeting calendar. Pure functions; tested in src/test/edge-signals.test.ts.
// ─────────────────────────────────────────────────────────────────────────────

import { publishedIndex, type WeightableItem } from '@/lib/scoring-weights';
import { speakerOf, COMMITTEE_ROSTER, isCurrent, isFomcVoter, type RosterMember } from '@/data/committee-roster';

export interface Item extends WeightableItem {
  stat_metric?: string | null;
}
export interface Obs { date: string; value: number }
type Bank = 'FED' | 'ECB';

const DAY = 86400000;
export const iso = (d: Date) => d.toISOString().slice(0, 10);
export const addDays = (date: string, n: number) => iso(new Date(new Date(date + 'T00:00:00Z').getTime() + n * DAY));
const daysBetween = (a: string, b: string) => Math.round((new Date(b).getTime() - new Date(a).getTime()) / DAY);
const scored = (i: Item) => Math.abs(i.net_score) > 0.001;
const mean = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);
const r3 = (x: number | null) => (x == null || !Number.isFinite(x) ? null : Math.round(x * 1000) / 1000);

function std(xs: number[]): number | null {
  const m = mean(xs);
  if (m == null || xs.length < 2) return null;
  return Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1));
}

export function correlation(xs: number[], ys: number[]): number | null {
  const n = Math.min(xs.length, ys.length);
  if (n < 5) return null;
  const mx = mean(xs.slice(0, n))!, my = mean(ys.slice(0, n))!;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2; }
  return sxx && syy ? r3(sxy / Math.sqrt(sxx * syy)) : null;
}

/** OLS slope of y on x. */
export function slope(xs: number[], ys: number[]): number | null {
  const n = Math.min(xs.length, ys.length);
  if (n < 3) return null;
  const mx = mean(xs)!, my = mean(ys)!;
  let sxy = 0, sxx = 0;
  for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; }
  return sxx ? r3(sxy / sxx) : null;
}

/** Last observation on or before `date`. */
export function valueAt(obs: Obs[], date: string): number | null {
  let v: number | null = null;
  for (const o of obs) { if (o.date > date) break; v = o.value; }
  return v;
}

// ── Index history ──

export interface IndexPoint { date: string; comms: number | null; headline: number }

/** The Dashboard's index as it stood on each date (every `step` days), from items known by then. */
export function indexSeries(items: Item[], bank: Bank, from: string, to: string, step = 1): IndexPoint[] {
  const out: IndexPoint[] = [];
  const sorted = [...items].filter(i => i.bank === bank).sort((a, b) => a.item_date.localeCompare(b.item_date));
  for (let d = from; d <= to; d = addDays(d, step)) {
    const known = sorted.filter(i => i.item_date <= d);
    const idx = publishedIndex(known, bank, new Date(d + 'T23:59:59Z'));
    out.push({ date: d, comms: idx.text.n ? idx.text.avg : null, headline: idx.avg });
  }
  return out;
}

// ── 1. Tone–pricing gap ──

export interface GapPoint { date: string; dTone: number; dYieldBp: number; gap: number }
export interface GapResult {
  points: GapPoint[];
  latest: GapPoint | null;
  /** corr(gap today, yield change over the next `window` days): > 0 means the gap tends to close with pricing following words. */
  predictiveCorr: number | null;
  /** Hit rate of the gap's sign predicting the sign of the next-window yield change, when |gap| > 1. */
  signHitRate: number | null;
  samples: number;
}

/**
 * Change in the comms index over `window` days vs the change in the market yield (bp) over the same days,
 * each as a z-score over the whole sample. gap = z(Δtone) − z(Δyield): > 0 means words turned more hawkish
 * than pricing did (pricing behind the committee).
 */
export function tonePricingGap(index: IndexPoint[], yields: Obs[], window = 10): GapResult {
  const raw: { date: string; dTone: number; dYieldBp: number; fwdBp: number | null }[] = [];
  for (let i = window; i < index.length; i++) {
    const a = index[i - window], b = index[i];
    if (a.comms == null || b.comms == null) continue;
    const y0 = valueAt(yields, a.date), y1 = valueAt(yields, b.date);
    if (y0 == null || y1 == null) continue;
    const yF = valueAt(yields, addDays(b.date, window));
    const lastYield = yields.length ? yields[yields.length - 1].date : '';
    raw.push({
      date: b.date, dTone: b.comms - a.comms, dYieldBp: (y1 - y0) * 100,
      fwdBp: yF != null && addDays(b.date, window) <= lastYield ? (yF - y1) * 100 : null,
    });
  }
  const sT = std(raw.map(r => r.dTone)), sY = std(raw.map(r => r.dYieldBp));
  const mT = mean(raw.map(r => r.dTone)) ?? 0, mY = mean(raw.map(r => r.dYieldBp)) ?? 0;
  if (!sT || !sY) return { points: [], latest: null, predictiveCorr: null, signHitRate: null, samples: raw.length };
  const points = raw.map(r => ({
    date: r.date, dTone: r3(r.dTone)!, dYieldBp: Math.round(r.dYieldBp * 10) / 10,
    gap: r3((r.dTone - mT) / sT - (r.dYieldBp - mY) / sY)!,
  }));
  const withFwd = raw.map((r, i) => ({ gap: points[i].gap, fwd: r.fwdBp })).filter(x => x.fwd != null) as { gap: number; fwd: number }[];
  const strong = withFwd.filter(x => Math.abs(x.gap) > 1 && x.fwd !== 0);
  return {
    points,
    latest: points[points.length - 1] ?? null,
    predictiveCorr: correlation(withFwd.map(x => x.gap), withFwd.map(x => x.fwd)),
    signHitRate: strong.length >= 5 ? r3(strong.filter(x => Math.sign(x.gap) === Math.sign(x.fwd)).length / strong.length) : null,
    samples: withFwd.length,
  };
}

// ── 2. Swing-voter map ──

export interface VoterStance {
  name: string;
  role: string;
  institution: string;
  stance: number | null;      // recency-weighted mean score of their communications
  /** Dissented at the latest decision, and in which direction. */
  dissent?: 'hike' | 'cut' | 'other' | null;
  n: number;                  // communications in the window
  last: string | null;
  distance: number | null;    // stance − committee median
  swing: boolean;             // within the swing band of the median
}
export interface VoterMap {
  bank: Bank;
  asOf: string;
  voters: VoterStance[];
  median: number | null;
  medianVoter: string | null;
  /** Voters with a stance on each side of zero (hawkish / dovish lean). */
  hawks: number;
  doves: number;
  /** Voters who would have to cross zero for a majority of the ones with a stance to lean the other way. */
  toFlip: number | null;
  silent: string[];
}

const SWING_BAND = 0.1;

/**
 * Who votes as of `asOf`, from the roster as it stood that day: Fed Board + that year's rotating
 * presidents; ECB: the whole Governing Council (governors' votes rotate monthly; all attend).
 */
export function votersOf(bank: Bank, asOf: string): RosterMember[] {
  const year = +asOf.slice(0, 4);
  return COMMITTEE_ROSTER.filter(m => m.bank === bank && isCurrent(m, asOf) && (!m.since || m.since <= asOf)
    && (bank === 'ECB' || isFomcVoter(m, year)));
}

/** Latest decision's dissent, as parsed from the FOMC statement (text signals). */
export interface LatestDissent { meeting: string; dissenters: string | null; preferred: 'hike' | 'cut' | null }

export function swingVoterMap(items: Item[], bank: Bank, asOf: string, windowDays = 120, halfLife = 30, latestDissent?: LatestDissent | null): VoterMap {
  const from = addDays(asOf, -windowDays);
  const comms = items.filter(i => i.bank === bank && !i.is_statistical && scored(i) && i.item_date >= from && i.item_date <= asOf);
  const voters: VoterStance[] = votersOf(bank, asOf).map(m => {
    const own = comms.filter(i => speakerOf(i.title, bank, i.item_date) === m);
    let num = 0, den = 0;
    for (const i of own) { const w = 0.5 ** (daysBetween(i.item_date, asOf) / halfLife); num += w * i.net_score; den += w; }
    const surname = m.name.split(' ').slice(-1)[0];
    const dissented = !!latestDissent?.dissenters && new RegExp(`\\b${surname}\\b`).test(latestDissent.dissenters);
    return {
      name: m.name, role: m.role, institution: m.institution,
      dissent: dissented ? (latestDissent!.preferred ?? 'other') : null,
      stance: den ? r3(num / den) : null, n: own.length,
      last: own.map(i => i.item_date).sort().pop() ?? null, distance: null, swing: false,
    };
  });
  const known = voters.filter(v => v.stance != null).sort((a, b) => a.stance! - b.stance!);
  let median: number | null = null, medianVoter: string | null = null;
  if (known.length) {
    const mid = Math.floor((known.length - 1) / 2);
    median = known.length % 2 ? known[mid].stance! : r3((known[mid].stance! + known[mid + 1].stance!) / 2);
    medianVoter = known[mid].name;
  }
  for (const v of voters) {
    if (v.stance == null || median == null) continue;
    v.distance = r3(v.stance - median);
    v.swing = Math.abs(v.distance!) <= SWING_BAND;
  }
  const hawks = known.filter(v => v.stance! > 0).length, doves = known.filter(v => v.stance! < 0).length;
  const majority = Math.floor(known.length / 2) + 1;
  const toFlip = known.length ? Math.max(0, majority - Math.min(hawks, doves)) : null;
  return {
    bank, asOf, median, medianVoter, hawks, doves, toFlip,
    voters: voters.sort((a, b) => (b.stance ?? -9) - (a.stance ?? -9)),
    silent: voters.filter(v => v.stance == null).map(v => v.name),
  };
}

// ── 3. Last word before the blackout ──

/** Start of the Fed blackout: the second Saturday before the meeting's first day (decision date − 1). */
export function fedBlackoutStart(decisionDate: string): string {
  const day1 = addDays(decisionDate, -1);
  let d = addDays(day1, -1);
  while (new Date(d + 'T00:00:00Z').getUTCDay() !== 6) d = addDays(d, -1);
  return addDays(d, -7);
}

/** Start of the ECB quiet period: one week before the meeting's first day (decision date − 1). */
export const ecbQuietStart = (decisionDate: string) => addDays(decisionDate, -8);

export interface LastWord {
  bank: Bank;
  meeting: string;
  blackoutStart: string;
  windowStart: string;
  /** Mean voter tone in the 14 days before the blackout. */
  lastWord: number | null;
  /** Mean voter tone in the 30 days before that window. */
  prior: number | null;
  shift: number | null;
  n: number;
  speakers: string[];
  /** Chief economist's (Lane's) tone in the window — the ECB's usual pre-meeting preview. */
  lane: number | null;
  bps?: number;
}

export function lastWordBeforeBlackout(items: Item[], bank: Bank, meeting: { date: string; bps?: number }, windowDays = 14): LastWord {
  const blackoutStart = bank === 'FED' ? fedBlackoutStart(meeting.date) : ecbQuietStart(meeting.date);
  const windowStart = addDays(blackoutStart, -windowDays);
  const priorStart = addDays(windowStart, -30);
  const voters = new Set(votersOf(bank, meeting.date).map(m => m.name));
  const comms = items.filter(i => i.bank === bank && !i.is_statistical && scored(i));
  const byVoter = (from: string, to: string) => comms
    .filter(i => i.item_date >= from && i.item_date < to)
    .map(i => ({ i, m: speakerOf(i.title, bank, i.item_date) }))
    .filter(x => x.m && voters.has(x.m.name));
  const inWindow = byVoter(windowStart, blackoutStart);
  const before = byVoter(priorStart, windowStart);
  const lastWord = r3(mean(inWindow.map(x => x.i.net_score)));
  const prior = r3(mean(before.map(x => x.i.net_score)));
  const lane = r3(mean(inWindow.filter(x => x.m!.name === 'Philip Lane').map(x => x.i.net_score)));
  return {
    bank, meeting: meeting.date, blackoutStart, windowStart, lastWord, prior,
    shift: lastWord != null && prior != null ? r3(lastWord - prior) : null,
    n: inWindow.length, speakers: [...new Set(inWindow.map(x => x.m!.name))],
    lane: bank === 'ECB' ? lane : null, bps: meeting.bps,
  };
}

/** How often the sign of the pre-blackout shift matched the direction of the decision (moves only). */
export function lastWordHitRate(rows: LastWord[]): { hits: number; total: number; rate: number | null } {
  const moves = rows.filter(r => typeof r.bps === 'number' && r.bps !== 0 && r.shift != null && r.shift !== 0);
  const hits = moves.filter(r => Math.sign(r.shift!) === Math.sign(r.bps!)).length;
  return { hits, total: moves.length, rate: moves.length ? r3(hits / moves.length) : null };
}

// ── 6. Reaction elasticity ──

export interface Elasticity {
  metric: string;
  releases: number;
  /** Slope of the member-tone change (14d after − 14d before) on the release's score. */
  recent: number | null;
  earlier: number | null;
  change: number | null;
}

const MIN_RELEASES = 5;

/** How strongly communication tone reacts to data releases, recent 12 months vs the 12 before. */
export function reactionElasticity(items: Item[], bank: Bank, asOf: string, minAbsScore = 0.2): Elasticity[] {
  const comms = items.filter(i => i.bank === bank && !i.is_statistical && scored(i));
  const toneBetween = (from: string, to: string) => mean(comms.filter(i => i.item_date >= from && i.item_date < to).map(i => i.net_score));
  const stats = items.filter(i => i.bank === bank && i.is_statistical && Math.abs(i.net_score) >= minAbsScore && i.stat_metric
    && addDays(i.item_date, 14) <= asOf);
  const metrics = [...new Set(stats.map(s => s.stat_metric!))];
  const cut = addDays(asOf, -365), cut2 = addDays(asOf, -730);
  const out: Elasticity[] = [];
  for (const metric of metrics) {
    const pts = stats.filter(s => s.stat_metric === metric).map(s => {
      const after = toneBetween(s.item_date, addDays(s.item_date, 14));
      const before = toneBetween(addDays(s.item_date, -14), s.item_date);
      return after == null || before == null ? null : { date: s.item_date, x: s.net_score, y: after - before };
    }).filter(Boolean) as { date: string; x: number; y: number }[];
    if (pts.length < 4) continue;
    // Data releases only: daily market series (spreads, breakevens) are not releases members react to.
    const perYear = pts.filter(p => p.date >= cut).length;
    if (perYear > 24) continue;
    const rec = pts.filter(p => p.date >= cut), old = pts.filter(p => p.date < cut && p.date >= cut2);
    // A slope on fewer than MIN_RELEASES points is noise: report none.
    const recent = rec.length >= MIN_RELEASES ? slope(rec.map(p => p.x), rec.map(p => p.y)) : null;
    const earlier = old.length >= MIN_RELEASES ? slope(old.map(p => p.x), old.map(p => p.y)) : null;
    if (recent == null && earlier == null) continue;
    out.push({ metric, releases: pts.length, recent, earlier, change: recent != null && earlier != null ? r3(recent - earlier) : null });
  }
  return out.sort((a, b) => Math.abs(b.recent ?? 0) - Math.abs(a.recent ?? 0));
}

// ── 8. Fed → ECB lead-lag and the surprise differential ──

export interface LeadLag {
  /** corr(Fed tone change at t, ECB tone change at t + lag weeks), lags 0..maxLag. */
  byLag: { lag: number; corr: number | null }[];
  best: { lag: number; corr: number } | null;
  /** Surprise = weekly comms index minus its 4-week average. EUR/USD lean = ECB surprise − Fed surprise. */
  latest: { date: string; fedSurprise: number; ecbSurprise: number; eurusdLean: number } | null;
}

export function leadLag(fed: IndexPoint[], ecb: IndexPoint[], maxLag = 8): LeadLag {
  const dates = fed.map(p => p.date).filter(d => ecb.some(e => e.date === d));
  const f = dates.map(d => fed.find(p => p.date === d)!.comms), e = dates.map(d => ecb.find(p => p.date === d)!.comms);
  const df: (number | null)[] = [], de: (number | null)[] = [];
  for (let i = 1; i < dates.length; i++) {
    df.push(f[i] != null && f[i - 1] != null ? f[i]! - f[i - 1]! : null);
    de.push(e[i] != null && e[i - 1] != null ? e[i]! - e[i - 1]! : null);
  }
  const byLag = Array.from({ length: maxLag + 1 }, (_, lag) => {
    const xs: number[] = [], ys: number[] = [];
    for (let i = 0; i + lag < df.length; i++) if (df[i] != null && de[i + lag] != null) { xs.push(df[i]!); ys.push(de[i + lag]!); }
    return { lag, corr: correlation(xs, ys) };
  });
  const best = byLag.filter(b => b.lag > 0 && b.corr != null).sort((a, b) => Math.abs(b.corr!) - Math.abs(a.corr!))[0] ?? null;
  const surprise = (vals: (number | null)[], i: number) => {
    const w = vals.slice(Math.max(0, i - 4), i).filter((v): v is number => v != null);
    return vals[i] != null && w.length ? vals[i]! - mean(w)! : null;
  };
  const n = dates.length - 1;
  const fs = n >= 0 ? surprise(f, n) : null, es = n >= 0 ? surprise(e, n) : null;
  return {
    byLag, best: best ? { lag: best.lag, corr: best.corr! } : null,
    latest: fs != null && es != null ? { date: dates[n], fedSurprise: r3(fs)!, ecbSurprise: r3(es)!, eurusdLean: r3(es - fs)! } : null,
  };
}
