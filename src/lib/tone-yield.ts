// ─────────────────────────────────────────────────────────────────────────────
// Tone vs the 2-year yield, week by week: which one moves first, and when does the committee
// push back against the market instead of following it? No AI: frozen scores and published yields.
//
// Tone is the FLOW, the mean score of what was said in a week, not the 45-day index: the index's
// window echoes each item back when it drops out (~6 weeks later) and fakes lead–lag patterns.
// The signal is the SHIFT, that week's tone against the committee's own previous 8 weeks: tone is a
// level and yields are changes, so long hawkish or dovish stretches (2020, 2022–23) would otherwise
// correlate with yield moves at every lag and look like a lead in whichever direction is stronger.
// ─────────────────────────────────────────────────────────────────────────────

import { addDays, valueAt, correlation, type Item, type Obs } from '@/lib/edge-signals';

export interface ToneWeek {
  /** Friday closing the week (Sat–Fri). */
  date: string;
  /** 2-year yield change over the week, bp. */
  dYieldBp: number | null;
  /** Mean score of the communications that week; null when nobody spoke. */
  tone: number | null;
  /** Tone against the mean of the previous SHIFT_WEEKS weeks with communications (needs 3); null otherwise. */
  shift: number | null;
  n: number;
}

export const SHIFT_WEEKS = 8;

const scored = (i: Item) => !i.is_statistical && Math.abs(i.net_score) > 0.001;
const fridayOnOrAfter = (d: string) => { while (new Date(d + 'T00:00:00Z').getUTCDay() !== 5) d = addDays(d, 1); return d; };
const avg = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
const sd = (xs: number[]) => { const m = avg(xs); return Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / Math.max(1, xs.length - 1)); };
const r3 = (x: number) => Math.round(x * 1000) / 1000;

export function weeklyToneYield(items: Item[], bank: 'FED' | 'ECB', yields: Obs[], from: string, to: string): ToneWeek[] {
  const comms = items.filter(i => i.bank === bank && scored(i)).sort((a, b) => a.item_date.localeCompare(b.item_date));
  const out: ToneWeek[] = [];
  let prev = fridayOnOrAfter(from);
  for (let fri = addDays(prev, 7); fri <= to; prev = fri, fri = addDays(fri, 7)) {
    const y0 = valueAt(yields, prev), y1 = valueAt(yields, fri);
    const week = comms.filter(i => i.item_date > prev && i.item_date <= fri);
    out.push({
      date: fri,
      dYieldBp: y0 != null && y1 != null ? Math.round((y1 - y0) * 1000) / 10 : null,
      tone: week.length ? r3(avg(week.map(i => i.net_score))) : null,
      shift: null,
      n: week.length,
    });
  }
  out.forEach((w, i) => {
    if (w.tone == null) return;
    const prior = out.slice(Math.max(0, i - SHIFT_WEEKS), i).filter(p => p.tone != null).map(p => p.tone!);
    if (prior.length >= 3) w.shift = r3(w.tone - avg(prior));
  });
  return out;
}

/** Yield change over the two weeks before week t (bp), or null. */
const before2 = (w: ToneWeek[], t: number) => (t >= 2 && w[t - 1].dYieldBp != null && w[t - 2].dYieldBp != null ? w[t - 1].dYieldBp! + w[t - 2].dYieldBp! : null);
/** Yield change over the two weeks after week t (bp), or null. */
const after2 = (w: ToneWeek[], t: number) => (t + 2 < w.length && w[t + 1].dYieldBp != null && w[t + 2].dYieldBp != null ? w[t + 1].dYieldBp! + w[t + 2].dYieldBp! : null);

export type LeadVerdict = 'yields-lead' | 'tone-leads' | 'no-link' | 'too-little-data';

export interface LeadLagResult {
  /** Weeks with communications and yields on both sides. */
  n: number;
  /** corr(shift_t, yield change in the 2 weeks before). */
  before: number | null;
  /** corr(shift_t, yield change in the 2 weeks after). */
  after: number | null;
  /** 95% band for a correlation of n pairs. */
  band: number | null;
  verdict: LeadVerdict;
  /** corr(shift_t, weekly yield change at t+k), k = −6…6 (k < 0: yield first). */
  profile: { k: number; corr: number | null }[];
  from: string | null;
  /** The same test on each half of the weeks: a lead that shows in one half only is not stable. */
  halves?: { from: string; to: string; before: number | null; after: number | null; band: number | null }[];
  /** The verdict's direction is the stronger one, and positive, in both halves. */
  stable?: boolean;
}

export const MIN_WEEKS = 30;

export function leadLagToneYield(weeks: ToneWeek[]): LeadLagResult {
  const tone: number[] = [], b: number[] = [], a: number[] = [];
  weeks.forEach((w, t) => {
    const yb = before2(weeks, t), ya = after2(weeks, t);
    if (w.shift != null && yb != null && ya != null) { tone.push(w.shift); b.push(yb); a.push(ya); }
  });
  const n = tone.length;
  const profile = Array.from({ length: 13 }, (_, i) => i - 6).map(k => {
    const xs: number[] = [], ys: number[] = [];
    weeks.forEach((w, t) => { const v = weeks[t + k]?.dYieldBp; if (w.shift != null && v != null) { xs.push(w.shift); ys.push(v); } });
    const c = xs.length >= MIN_WEEKS ? correlation(xs, ys) : null;
    return { k, corr: c == null ? null : r3(c) };
  });
  const from = weeks.find(w => w.shift != null)?.date ?? null;
  if (n < MIN_WEEKS) return { n, before: null, after: null, band: null, verdict: 'too-little-data', profile, from };
  const before = correlation(tone, b), after = correlation(tone, a), band = 1.96 / Math.sqrt(n);
  const sigB = before != null && Math.abs(before) > band, sigA = after != null && Math.abs(after) > band;
  const verdict: LeadVerdict = sigB && Math.abs(before!) >= Math.abs(after ?? 0) ? 'yields-lead'
    : sigA && Math.abs(after!) > Math.abs(before ?? 0) ? 'tone-leads' : 'no-link';
  // stability: split the weeks with a shift in two and repeat (a regime turn, e.g. 2022, sits in one half)
  const used = weeks.map((w, t) => ({ w, t })).filter(({ w }) => w.shift != null);
  const mid = used[Math.floor(used.length / 2)]?.w.date;
  const half = (part: ToneWeek[]) => {
    const xs: number[] = [], bs: number[] = [], as: number[] = [];
    part.forEach((w, t) => { const yb = before2(part, t), ya = after2(part, t); if (w.shift != null && yb != null && ya != null) { xs.push(w.shift); bs.push(yb); as.push(ya); } });
    const cb = xs.length >= 10 ? correlation(xs, bs) : null, ca = xs.length >= 10 ? correlation(xs, as) : null;
    return { from: part[0]?.date ?? '', to: part[part.length - 1]?.date ?? '', before: cb == null ? null : r3(cb), after: ca == null ? null : r3(ca), band: xs.length ? r3(1.96 / Math.sqrt(xs.length)) : null };
  };
  const halves = mid ? [half(weeks.filter(w => w.date < mid)), half(weeks.filter(w => w.date >= mid))] : [];
  const leads = (h: { before: number | null; after: number | null }) => verdict === 'tone-leads'
    ? (h.after ?? 0) > 0 && (h.after ?? 0) > Math.abs(h.before ?? 0)
    : verdict === 'yields-lead' ? (h.before ?? 0) > 0 && (h.before ?? 0) > Math.abs(h.after ?? 0) : false;
  const stable = verdict !== 'no-link' && halves.length === 2 && halves.every(leads);
  return { n, before: before == null ? null : r3(before), after: after == null ? null : r3(after), band: r3(band), verdict, profile, from, halves, stable };
}

export type WeekStatus = 'followed' | 'pushback' | 'muted' | 'no-move';

export interface ResponseWeek {
  date: string;
  /** Yield change over the two weeks before (bp). */
  yieldBefore: number;
  tone: number;
  /** Tone against the previous 8 weeks' average. */
  shift: number;
  /** That shift against the usual size of weekly shifts (z). */
  toneZ: number;
  status: WeekStatus;
  /** Yield change over the two weeks after (bp), once known. */
  yieldAfter: number | null;
  n: number;
}

export interface ResponseMap {
  weeks: ResponseWeek[];
  /** Two-week yield moves smaller than this (bp) count as no move. */
  moveBp: number;
  /** After pushback weeks: how often yields then moved the way the committee pushed (2 weeks). */
  pushbackHit: { hits: number; total: number };
  /** After followed weeks: how often yields kept going the same way. */
  followHit: { hits: number; total: number };
}

const TONE_Z = 0.5;      // a shift this many standard deviations from zero counts as a clear lean
const MOVE_SD = 0.5;     // a two-week yield move of half a standard deviation counts as a move

/**
 * Each week with communications, against the yield move just before it: did the committee follow
 * the market (tone shifting the way yields moved), push back (shifting the other way), or stay muted?
 * The shift is against the committee's own recent tone, so a long hawkish stretch is not "following".
 */
export function responseMap(weeks: ToneWeek[]): ResponseMap {
  const rows: { t: number; yb: number; tone: number; shift: number }[] = [];
  weeks.forEach((w, t) => { const yb = before2(weeks, t); if (w.tone != null && w.shift != null && yb != null) rows.push({ t, yb, tone: w.tone, shift: w.shift }); });
  if (rows.length < 5) return { weeks: [], moveBp: 0, pushbackHit: { hits: 0, total: 0 }, followHit: { hits: 0, total: 0 } };
  const sS = sd(rows.map(r => r.shift)) || 1;
  const moveBp = Math.round(MOVE_SD * sd(rows.map(r => r.yb)) * 10) / 10;
  const out: ResponseWeek[] = rows.map(({ t, yb, tone, shift }) => {
    const z = shift / sS;
    const status: WeekStatus = Math.abs(yb) < moveBp ? 'no-move'
      : Math.abs(z) < TONE_Z ? 'muted'
      : Math.sign(z) === Math.sign(yb) ? 'followed' : 'pushback';
    return { date: weeks[t].date, yieldBefore: Math.round(yb * 10) / 10, tone, shift, toneZ: r3(z), status, yieldAfter: after2(weeks, t), n: weeks[t].n };
  });
  const hit = (s: WeekStatus, dir: (w: ResponseWeek) => number) => {
    const done = out.filter(w => w.status === s && w.yieldAfter != null && w.yieldAfter !== 0);
    return { hits: done.filter(w => Math.sign(w.yieldAfter!) === dir(w)).length, total: done.length };
  };
  return {
    weeks: out, moveBp,
    // pushback: the committee leaned against the move, so a hit is yields reversing toward the committee
    pushbackHit: hit('pushback', w => Math.sign(w.toneZ)),
    followHit: hit('followed', w => Math.sign(w.yieldBefore)),
  };
}
