// ─────────────────────────────────────────────────────────────────────────────
// Prediction track record: every stored prediction (prediction_cache) scored against what the
// bank then did (bps in src/data/meeting-schedule.ts). A prediction targets the first meeting on
// or after the day it was made, and only counts if it was made BEFORE the decision day.
//   Brier = Σ_k (p_k − o_k)²  over hike/hold/cut (0 perfect, 2 worst; "always hold" scores 0 on holds)
//   Log loss = −ln p(outcome), floored at p = 1%
// Baselines: "no change" (hold = 1) and "persistence" (repeat the last meeting's action).
// The market benchmark is the published pricing stored with each prediction from v7 on.
// ─────────────────────────────────────────────────────────────────────────────

export type Action = 'hike' | 'hold' | 'cut';
export interface Probs { hike: number; hold: number; cut: number }

export interface StoredPrediction {
  created_at: string;
  bank: 'FED' | 'ECB';
  probs: Probs;
  market?: Probs | null;
  version?: string | null;
}

export interface Meeting { bank: string; date: string; bps?: number }

export interface ScoredForecast {
  made: string;           // YYYY-MM-DD
  daysBefore: number;
  probs: Probs;
  predicted: Action;
  hit: boolean;
  brier: number;
  logLoss: number;
  market?: { probs: Probs; brier: number; hit: boolean } | null;
}

export interface MeetingRecord {
  bank: 'FED' | 'ECB';
  date: string;
  outcome: Action;
  bps: number;
  /** Last prediction before the decision day. */
  final: ScoredForecast | null;
  /** Last prediction made at least 7 days before. */
  weekBefore: ScoredForecast | null;
  baselineHold: number;     // Brier of "no change"
  baselinePersist: number;  // Brier of "same action as the previous meeting"
  predictions: number;      // predictions stored for this meeting
}

export interface Summary {
  meetings: number;
  hitRate: number | null;
  brier: number | null;
  brierWeekBefore: number | null;
  logLoss: number | null;
  brierHold: number | null;
  brierPersist: number | null;
  /** Over meetings where a market snapshot was stored. */
  marketMeetings: number;
  brierMarket: number | null;
  brierModelVsMarket: number | null;
}

const ACTIONS: Action[] = ['hike', 'hold', 'cut'];
export const actionOf = (bps: number): Action => (bps > 0 ? 'hike' : bps < 0 ? 'cut' : 'hold');

export function normalize(p: Probs): Probs {
  const s = (p.hike || 0) + (p.hold || 0) + (p.cut || 0);
  return s > 0 ? { hike: (p.hike || 0) / s, hold: (p.hold || 0) / s, cut: (p.cut || 0) / s } : { hike: 0, hold: 1, cut: 0 };
}

export const argmax = (p: Probs): Action => ACTIONS.reduce((a, b) => (p[b] > p[a] ? b : a), 'hold' as Action);

export function brier(p: Probs, outcome: Action): number {
  return ACTIONS.reduce((s, k) => s + (p[k] - (k === outcome ? 1 : 0)) ** 2, 0);
}

export function logLoss(p: Probs, outcome: Action): number {
  return -Math.log(Math.max(0.01, p[outcome]));
}

const day = (iso: string) => iso.slice(0, 10);
const daysBetween = (a: string, b: string) => Math.round((new Date(b).getTime() - new Date(a).getTime()) / 86400000);
const mean = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);
const r3 = (x: number | null) => (x == null ? null : Math.round(x * 1000) / 1000);

function score(pred: StoredPrediction, meetingDate: string, outcome: Action): ScoredForecast {
  const probs = normalize(pred.probs);
  const market = pred.market ? normalize(pred.market) : null;
  return {
    made: day(pred.created_at),
    daysBefore: daysBetween(day(pred.created_at), meetingDate),
    probs,
    predicted: argmax(probs),
    hit: argmax(probs) === outcome,
    brier: brier(probs, outcome),
    logLoss: logLoss(probs, outcome),
    market: market ? { probs: market, brier: brier(market, outcome), hit: argmax(market) === outcome } : null,
  };
}

/** One record per decided meeting that has at least one prediction made before it. */
export function buildTrackRecord(predictions: StoredPrediction[], meetings: Meeting[]): MeetingRecord[] {
  const out: MeetingRecord[] = [];
  for (const bank of ['FED', 'ECB'] as const) {
    const ms = meetings.filter(m => m.bank === bank).sort((a, b) => a.date.localeCompare(b.date));
    const ps = predictions.filter(p => p.bank === bank).sort((a, b) => a.created_at.localeCompare(b.created_at));
    ms.forEach((m, i) => {
      if (typeof m.bps !== 'number') return;                         // not decided yet
      const prev = ms[i - 1]?.date ?? '0000-00-00';
      // made after the previous decision day and before this one; both decision days are excluded,
      // since a prediction stored that day may postdate the announcement
      const targeting = ps.filter(p => day(p.created_at) > prev && day(p.created_at) < m.date);
      if (!targeting.length) return;
      const outcome = actionOf(m.bps);
      const last = targeting[targeting.length - 1];
      const weekOut = [...targeting].reverse().find(p => daysBetween(day(p.created_at), m.date) >= 7) ?? null;
      const prevAction = typeof ms[i - 1]?.bps === 'number' ? actionOf(ms[i - 1].bps as number) : 'hold';
      const persist: Probs = { hike: 0, hold: 0, cut: 0, [prevAction]: 1 } as Probs;
      out.push({
        bank, date: m.date, outcome, bps: m.bps,
        final: score(last, m.date, outcome),
        weekBefore: weekOut ? score(weekOut, m.date, outcome) : null,
        baselineHold: brier({ hike: 0, hold: 1, cut: 0 }, outcome),
        baselinePersist: brier(persist, outcome),
        predictions: targeting.length,
      });
    });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

export function summarize(records: MeetingRecord[]): Summary {
  const finals = records.filter(r => r.final).map(r => r.final!);
  const withMarket = records.filter(r => r.final?.market);
  return {
    meetings: finals.length,
    hitRate: r3(mean(finals.map(f => (f.hit ? 1 : 0)))),
    brier: r3(mean(finals.map(f => f.brier))),
    brierWeekBefore: r3(mean(records.filter(r => r.weekBefore).map(r => r.weekBefore!.brier))),
    logLoss: r3(mean(finals.map(f => f.logLoss))),
    brierHold: r3(mean(records.filter(r => r.final).map(r => r.baselineHold))),
    brierPersist: r3(mean(records.filter(r => r.final).map(r => r.baselinePersist))),
    marketMeetings: withMarket.length,
    brierMarket: r3(mean(withMarket.map(r => r.final!.market!.brier))),
    brierModelVsMarket: r3(mean(withMarket.map(r => r.final!.brier))),
  };
}

/** Rows of prediction_cache (selected fields) → per-bank stored predictions. */
export function fromCacheRows(rows: Array<Record<string, unknown>>): StoredPrediction[] {
  const num = (v: unknown) => (v == null || v === '' ? NaN : Number(v));
  const out: StoredPrediction[] = [];
  for (const r of rows) {
    for (const [bank, k] of [['FED', 'fed'], ['ECB', 'ecb']] as const) {
      const probs = { hike: num(r[`${k}_hike`]), hold: num(r[`${k}_hold`]), cut: num(r[`${k}_cut`]) };
      if (![probs.hike, probs.hold, probs.cut].every(Number.isFinite)) continue;
      const m = { hike: num(r[`${k}_mkt_hike`]), hold: num(r[`${k}_mkt_hold`]), cut: num(r[`${k}_mkt_cut`]) };
      out.push({
        created_at: String(r.created_at), bank, probs,
        market: [m.hike, m.hold, m.cut].every(Number.isFinite) ? m : null,
        version: (r.version as string) ?? null,
      });
    }
  }
  return out;
}
