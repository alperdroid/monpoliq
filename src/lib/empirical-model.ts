// ─────────────────────────────────────────────────────────────────────────────
// Fitted decision model: P(hike) and P(cut) at a meeting from what was known the day before, fitted on
// every recorded decision since 2017 (POLICY_CALENDAR: the history plus the live calendar, both banks
// pooled). Two L2-regularised logistic regressions on standardised inputs; P(hold) is the remainder.
// No AI. Inputs:
//   comms          the communications index (45-day, as published)
//   anchor         recent rate actions: each decision in 25bp steps × 0.45, halved every h days, clamped
//                  to ±0.70 (the published anchor's formula). h is chosen from the meetings before each call
//                  (lowest in-sample log loss among ANCHOR_HALF_LIVES); it settles on 60 days, which the
//                  published index has used since Nov 2026 (ANCHOR_PARAMS).
//   lastWordShift  the last word before the blackout against the weeks before it
//   lastMove       direction of the previous decision (+1 hike, −1 cut, 0 hold): moves come in runs
//   shortRate      the 6-month market rate minus the policy rate (Fed: mid of the target range; ECB:
//                  deposit rate): what markets price for the coming months. Left out when the rates
//                  could not be loaded.
// The data channel is not an input: its stored history starts in 2025, so it cannot be fitted on 2017–2024.
// Judged walk-forward: every meeting from 2018 (2017 is the first year to learn from) is predicted by a model
// fitted only on the meetings before it, so the reported score is what the model would have said at the time.
// ─────────────────────────────────────────────────────────────────────────────

import { publishedIndex, ANCHOR_PARAMS } from '@/lib/scoring-weights';
import { lastWordBeforeBlackout, addDays, valueAt, type Item, type Obs } from '@/lib/edge-signals';
import { brier, actionOf, argmax, type Action, type Probs } from '@/lib/track-record';
import { POLICY_CALENDAR, policyRateOn } from '@/data/meeting-schedule';

export const FEATURES = ['comms', 'anchor', 'lastWordShift', 'lastMove', 'shortRate'] as const;
export type FeatureName = typeof FEATURES[number];
export const FEATURE_LABEL: Record<FeatureName, string> = {
  comms: 'communications index',
  anchor: 'recent rate actions',
  lastWordShift: 'last word before the blackout',
  lastMove: 'direction of the last move',
  shortRate: '6-month rate minus the policy rate',
};

type Bank = 'FED' | 'ECB';
export type ShortRates = Record<Bank, Obs[]>;

export interface MeetingRow {
  bank: Bank;
  date: string;
  x: number[];               // in the order of the features used (FEATURES, without shortRate when no rates)
  outcome: Action | null;    // null for an undecided meeting
  /** The anchor input at each candidate half-life (days → value); x[1] holds the published one. */
  anchors?: Record<number, number>;
}

/** Half-lives (days) the rate-action input may take; the one that fits the earlier meetings best is used. */
export const ANCHOR_HALF_LIVES = [30, 45, 60, 90, 120, 180] as const;
/** The published index's anchor half-life (ANCHOR_PARAMS), used when a row has no candidates. */
export const PUBLISHED_HALF_LIFE: number = ANCHOR_PARAMS.half_life_days;

/** Recent rate actions as known on `asOf`: Σ bps/25 × 0.45 × 0.5^(age/h) over max(180, 2h) days, clamped to ±0.70. */
export function rateActions(bank: Bank, asOf: string, halfLife: number): number {
  const window = Math.max(180, 2 * halfLife);
  let s = 0;
  for (const m of POLICY_CALENDAR) {
    if (m.date > asOf) break;
    if (m.bank !== bank || typeof m.bps !== 'number') continue;
    const age = (new Date(asOf + 'T00:00:00Z').getTime() - new Date(m.date + 'T00:00:00Z').getTime()) / 86400000;
    if (age <= window) s += (m.bps / 25) * 0.45 * Math.pow(0.5, age / halfLife);
  }
  return Math.round(Math.max(-0.7, Math.min(0.7, s)) * 1000) / 1000;
}

/** Policy rate the market compares with: the Fed's target-range midpoint, the ECB's deposit rate. */
export const policyLevel = (bank: Bank, date: string) => policyRateOn(bank, date) - (bank === 'FED' ? 0.125 : 0);

/** True when both banks' 6-month series start before the first meeting in the calendar. */
export function ratesCover(rates: ShortRates | null | undefined): rates is ShortRates {
  const first = POLICY_CALENDAR[0]?.date ?? '0000';
  return !!rates && (['FED', 'ECB'] as const).every(b => rates[b]?.length > 0 && rates[b][0].date < first);
}

export const featuresUsed = (rates: ShortRates | null): FeatureName[] =>
  rates ? [...FEATURES] : FEATURES.filter(f => f !== 'shortRate');

/** Inputs of a meeting as known the day before it (items dated before the meeting only). */
export function meetingFeatures(items: Item[], bank: Bank, meeting: { date: string; bps?: number }, rates: ShortRates | null = null): MeetingRow {
  const asOf = addDays(meeting.date, -1);
  const known = items.filter(i => i.bank === bank && i.item_date <= asOf);
  const idx = publishedIndex(known, bank, new Date(asOf + 'T23:59:59Z'));
  const lw = lastWordBeforeBlackout(known, bank, meeting);
  let prev: number | null = null;
  for (const m of POLICY_CALENDAR) {
    if (m.date >= meeting.date) break;
    if (m.bank === bank && typeof m.bps === 'number') prev = m.bps;
  }
  const x = [idx.text.n ? idx.text.avg : 0, idx.anchor.score, lw.shift ?? 0, prev == null ? 0 : Math.sign(prev)];
  if (rates) {
    const r = valueAt(rates[bank], asOf);
    x.push(r == null ? 0 : Math.round((r - policyLevel(bank, asOf)) * 1000) / 1000);
  }
  const anchors = Object.fromEntries(ANCHOR_HALF_LIVES.map(h => [h, rateActions(bank, asOf, h)]));
  return { bank, date: meeting.date, x, outcome: typeof meeting.bps === 'number' ? actionOf(meeting.bps) : null, anchors };
}

/** The row's inputs with the rate-action input at half-life `h` (unchanged when the row has no candidates). */
export const inputsAt = (r: MeetingRow, h: number): number[] => {
  const v = r.anchors?.[h];
  if (v == null) return r.x;
  const x = [...r.x];
  x[1] = v;
  return x;
};

/** The half-life whose fit explains `train` best (in-sample log loss; every candidate has the same inputs). */
export function chooseHalfLife(train: MeetingRow[], lambda = 1): number {
  const decided = train.filter(r => r.outcome);
  if (!decided.some(r => r.anchors)) return PUBLISHED_HALF_LIFE;
  let best: number = PUBLISHED_HALF_LIFE, bestLoss = Infinity;
  for (const h of ANCHOR_HALF_LIVES) {
    const rows = decided.map(r => ({ ...r, x: inputsAt(r, h) }));
    const m = fitDecisionModel(rows, lambda);
    const loss = rows.reduce((s, r) => s - Math.log(Math.max(0.01, predictDecision(m, r.x)[r.outcome!])), 0);
    if (loss < bestLoss - 1e-9) { bestLoss = loss; best = h; }
  }
  return best;
}

const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));

export interface Logit { w: number[]; b: number; mean: number[]; sd: number[] }

/** Solves A·x = v by Gaussian elimination with partial pivoting (A is small and positive definite here). */
function solve(A: number[][], v: number[]): number[] {
  const n = v.length, M = A.map((r, i) => [...r, v[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = c + 1; r < n; r++) {
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) x[r] = (M[r][n] - M[r].slice(r + 1, n).reduce((s, a, k) => s + a * x[r + 1 + k], 0)) / M[r][r];
  return x;
}

/**
 * L2-regularised logistic regression on standardised inputs, fitted exactly by Newton's method:
 * minimises Σ log loss + (λ/2)·|w|² (the intercept is not penalised).
 */
export function fitLogit(X: number[][], y: number[], lambda = 1): Logit {
  const n = X.length, k = X[0]?.length ?? 0;
  const mean = Array.from({ length: k }, (_, j) => X.reduce((s, r) => s + r[j], 0) / n);
  const sd = Array.from({ length: k }, (_, j) => Math.sqrt(X.reduce((s, r) => s + (r[j] - mean[j]) ** 2, 0) / n) || 1);
  const pos = y.reduce((s, v) => s + v, 0);
  // no events (or only events) to learn from: a constant, smoothed base rate
  if (pos === 0 || pos === n) {
    const rate = (pos + 0.5) / (n + 1);
    return { w: new Array(k).fill(0), b: Math.log(rate / (1 - rate)), mean, sd };
  }
  const Z = X.map(r => [1, ...r.map((v, j) => (v - mean[j]) / sd[j])]);
  const rate = pos / n;
  let beta = [Math.log(rate / (1 - rate)), ...new Array(k).fill(0)];
  const loss = (bt: number[]) => Z.reduce((s, z, i) => {
    const p = Math.min(1 - 1e-12, Math.max(1e-12, sigmoid(z.reduce((a, v, j) => a + v * bt[j], 0))));
    return s - (y[i] ? Math.log(p) : Math.log(1 - p));
  }, 0) + (lambda / 2) * bt.slice(1).reduce((s, v) => s + v * v, 0);
  let f = loss(beta);
  for (let it = 0; it < 100; it++) {
    const g = new Array(k + 1).fill(0);
    const H = Array.from({ length: k + 1 }, () => new Array(k + 1).fill(0));
    Z.forEach((z, i) => {
      const p = sigmoid(z.reduce((a, v, j) => a + v * beta[j], 0)), e = p - y[i], w = p * (1 - p);
      for (let a = 0; a <= k; a++) { g[a] += e * z[a]; for (let b = 0; b <= k; b++) H[a][b] += w * z[a] * z[b]; }
    });
    for (let j = 1; j <= k; j++) { g[j] += lambda * beta[j]; H[j][j] += lambda; }
    H[0][0] += 1e-9;
    const step = solve(H, g);
    // backtrack until the loss falls (pure Newton can overshoot on nearly separable data)
    let t = 1, next = beta, fn = f;
    for (let h = 0; h < 30; h++, t /= 2) {
      next = beta.map((v, j) => v - t * step[j]);
      fn = loss(next);
      if (fn <= f) break;
    }
    const moved = Math.max(...next.map((v, j) => Math.abs(v - beta[j])));
    beta = next; f = fn;
    if (moved < 1e-9) break;
  }
  return { w: beta.slice(1), b: beta[0], mean, sd };
}

export const predictLogit = (m: Logit, x: number[]) => sigmoid(m.b + x.reduce((s, v, j) => s + ((v - m.mean[j]) / m.sd[j]) * m.w[j], 0));

export interface DecisionModel { hike: Logit; cut: Logit; n: number }

export function fitDecisionModel(rows: MeetingRow[], lambda = 1): DecisionModel {
  const train = rows.filter(r => r.outcome);
  const X = train.map(r => r.x);
  return {
    hike: fitLogit(X, train.map(r => (r.outcome === 'hike' ? 1 : 0)), lambda),
    cut: fitLogit(X, train.map(r => (r.outcome === 'cut' ? 1 : 0)), lambda),
    n: train.length,
  };
}

export function predictDecision(m: DecisionModel, x: number[]): Probs {
  let hike = predictLogit(m.hike, x), cut = predictLogit(m.cut, x);
  const s = hike + cut;
  if (s > 0.98) { hike *= 0.98 / s; cut *= 0.98 / s; }
  const r = (v: number) => Math.round(v * 1000) / 1000;
  return { hike: r(hike), cut: r(cut), hold: r(1 - hike - cut) };
}

export interface Evaluation {
  /** First meeting judged. */
  from: string | null;
  n: number;
  moves: number;
  /** Hikes and cuts the model's most likely outcome got right. */
  movesCalled: number;
  /** Mean walk-forward Brier of the fitted model. */
  brier: number | null;
  /** Mean Brier of "no change" on the same meetings. */
  brierHold: number | null;
  hitRate: number | null;
  rows: { bank: string; date: string; outcome: Action; probs: Probs; brier: number; hit: boolean; halfLife: number }[];
}

export const WALK_FORWARD_FROM = '2018-01-01';

/** Walk-forward: each decided meeting from `from` on predicted by a model fitted only on the meetings before it. */
export function walkForward(rows: MeetingRow[], from = WALK_FORWARD_FROM, lambda = 1): Evaluation {
  const decided = rows.filter(r => r.outcome).sort((a, b) => a.date.localeCompare(b.date));
  const out: Evaluation['rows'] = [];
  for (const r of decided) {
    if (r.date < from) continue;
    const train = decided.filter(t => t.date < r.date);
    if (train.length < 10) continue;
    const h = chooseHalfLife(train, lambda);
    const probs = predictDecision(fitDecisionModel(train.map(t => ({ ...t, x: inputsAt(t, h) })), lambda), inputsAt(r, h));
    out.push({ bank: r.bank, date: r.date, outcome: r.outcome!, probs, brier: brier(probs, r.outcome!), hit: argmax(probs) === r.outcome, halfLife: h });
  }
  const mean = (xs: number[]) => (xs.length ? Math.round(xs.reduce((s, x) => s + x, 0) / xs.length * 1000) / 1000 : null);
  const moves = out.filter(r => r.outcome !== 'hold');
  return {
    from: out[0]?.date ?? null,
    n: out.length,
    moves: moves.length,
    movesCalled: moves.filter(r => r.hit).length,
    brier: mean(out.map(r => r.brier)),
    brierHold: mean(out.map(r => brier({ hike: 0, hold: 1, cut: 0 }, r.outcome))),
    hitRate: mean(out.map(r => (r.hit ? 1 : 0))),
    rows: out,
  };
}

/** Standardised weights of the full fit, largest first: what moves the hike and cut odds. */
export function drivers(m: DecisionModel, features: FeatureName[]): { feature: FeatureName; hike: number; cut: number }[] {
  const r2 = (v: number) => Math.round(v * 100) / 100;
  return features.map((f, j) => ({ feature: f, hike: r2(m.hike.w[j] ?? 0), cut: r2(m.cut.w[j] ?? 0) }))
    .sort((a, b) => Math.max(Math.abs(b.hike), Math.abs(b.cut)) - Math.max(Math.abs(a.hike), Math.abs(a.cut)));
}

export interface NextCall { bank: 'FED' | 'ECB'; date: string; probs: Probs }
export interface FittedOutlook {
  evaluation: Evaluation;
  next: NextCall[];
  features: FeatureName[];
  /** Whether the 6-month market rates were available (else the model runs without them). */
  withRates: boolean;
  /** Decided meetings the final model was fitted on. */
  fittedOn: number;
  /** Half-life of the rate-action input chosen on all decided meetings (days). */
  halfLife: number;
  drivers: ReturnType<typeof drivers>;
}

/** Fit on every decided meeting since 2017, judge walk-forward, and call each bank's next meeting (no AI). */
export function fittedOutlook(allItems: unknown[], rates: ShortRates | null, today = new Date().toISOString().slice(0, 10)): FittedOutlook {
  const items = allItems as Item[];
  const r = ratesCover(rates) ? rates : null;
  const features = featuresUsed(r);
  const rows = POLICY_CALENDAR.filter(m => typeof m.bps === 'number').map(m => meetingFeatures(items, m.bank, m, r));
  const evaluation = walkForward(rows);
  const halfLife = chooseHalfLife(rows);
  const model = fitDecisionModel(rows.map(row => ({ ...row, x: inputsAt(row, halfLife) })));
  const next = (['FED', 'ECB'] as const).flatMap(b => {
    const m = POLICY_CALENDAR.find(x => x.bank === b && x.date > today && typeof x.bps !== 'number');
    return m ? [{ bank: b, date: m.date, probs: predictDecision(model, inputsAt(meetingFeatures(items, b, m, r), halfLife)) }] : [];
  });
  return { evaluation, next, features, withRates: !!r, fittedOn: model.n, halfLife, drivers: drivers(model, features) };
}
