// ─────────────────────────────────────────────────────────────────────────────
// Empirical decision model: P(hike) and P(cut) at a meeting from what was known the day before,
// fitted on the recorded decisions (both banks pooled). Two L2-regularised logistic regressions on
// standardised features; P(hold) is the remainder. Judged by leave-one-out: every meeting is
// predicted by a model fitted on all the other meetings, so the reported Brier is out of sample.
// Features: comms index, stats index, policy anchor, last-word shift before the blackout.
// ─────────────────────────────────────────────────────────────────────────────

import { publishedIndex } from '@/lib/scoring-weights';
import { lastWordBeforeBlackout, addDays, type Item } from '@/lib/edge-signals';
import { brier, actionOf, type Action, type Probs } from '@/lib/track-record';

export const FEATURES = ['comms', 'stats', 'anchor', 'lastWordShift'] as const;
export type FeatureName = typeof FEATURES[number];

export interface MeetingRow {
  bank: 'FED' | 'ECB';
  date: string;
  x: number[];               // FEATURES order
  outcome: Action | null;    // null for an undecided meeting
}

/** Features of a meeting as known the day before it (items dated before the meeting only). */
export function meetingFeatures(items: Item[], bank: 'FED' | 'ECB', meeting: { date: string; bps?: number }): MeetingRow {
  const asOf = addDays(meeting.date, -1);
  const known = items.filter(i => i.bank === bank && i.item_date <= asOf);
  const idx = publishedIndex(known, bank, new Date(asOf + 'T23:59:59Z'));
  const lw = lastWordBeforeBlackout(known, bank, meeting);
  return {
    bank, date: meeting.date,
    x: [idx.text.n ? idx.text.avg : 0, idx.stats.n ? idx.stats.avg : 0, idx.anchor.score, lw.shift ?? 0],
    outcome: typeof meeting.bps === 'number' ? actionOf(meeting.bps) : null,
  };
}

const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));

interface Logit { w: number[]; b: number; mean: number[]; sd: number[] }

/** L2-regularised logistic regression by gradient descent on standardised features. */
export function fitLogit(X: number[][], y: number[], lambda = 1, iters = 3000, lr = 0.1): Logit {
  const k = X[0]?.length ?? 0;
  const mean = Array.from({ length: k }, (_, j) => X.reduce((s, r) => s + r[j], 0) / X.length);
  const sd = Array.from({ length: k }, (_, j) => Math.sqrt(X.reduce((s, r) => s + (r[j] - mean[j]) ** 2, 0) / X.length) || 1);
  const Z = X.map(r => r.map((v, j) => (v - mean[j]) / sd[j]));
  const w = new Array(k).fill(0);
  // start the intercept at the base rate, so a rare event is not pushed toward 50%
  const rate = Math.min(0.99, Math.max(0.01, y.reduce((s, v) => s + v, 0) / y.length));
  let b = Math.log(rate / (1 - rate));
  const n = X.length;
  for (let it = 0; it < iters; it++) {
    const gw = new Array(k).fill(0); let gb = 0;
    for (let i = 0; i < n; i++) {
      const p = sigmoid(b + Z[i].reduce((s, z, j) => s + z * w[j], 0));
      const e = p - y[i];
      gb += e; for (let j = 0; j < k; j++) gw[j] += e * Z[i][j];
    }
    for (let j = 0; j < k; j++) w[j] -= lr * (gw[j] / n + (lambda / n) * w[j]);
    b -= lr * (gb / n);
  }
  return { w, b, mean, sd };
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
  n: number;
  moves: number;
  /** Mean leave-one-out Brier of the fitted model. */
  brier: number | null;
  /** Mean Brier of "no change" on the same meetings. */
  brierHold: number | null;
  hitRate: number | null;
  rows: { bank: string; date: string; outcome: Action; probs: Probs; brier: number }[];
}

/** Leave-one-out: each decided meeting predicted by a model fitted on all the others. */
export function leaveOneOut(rows: MeetingRow[], lambda = 1): Evaluation {
  const decided = rows.filter(r => r.outcome);
  const out: Evaluation['rows'] = [];
  for (let i = 0; i < decided.length; i++) {
    const train = decided.filter((_, j) => j !== i);
    if (!train.some(r => r.outcome === 'hike') && !train.some(r => r.outcome === 'cut')) continue;
    const m = fitDecisionModel(train, lambda);
    const probs = predictDecision(m, decided[i].x);
    out.push({ bank: decided[i].bank, date: decided[i].date, outcome: decided[i].outcome!, probs, brier: brier(probs, decided[i].outcome!) });
  }
  const mean = (xs: number[]) => (xs.length ? Math.round(xs.reduce((s, x) => s + x, 0) / xs.length * 1000) / 1000 : null);
  const argmax = (p: Probs): Action => (p.hike > p.hold && p.hike > p.cut ? 'hike' : p.cut > p.hold ? 'cut' : 'hold');
  return {
    n: out.length,
    moves: out.filter(r => r.outcome !== 'hold').length,
    brier: mean(out.map(r => r.brier)),
    brierHold: mean(out.map(r => brier({ hike: 0, hold: 1, cut: 0 }, r.outcome))),
    hitRate: mean(out.map(r => (argmax(r.probs) === r.outcome ? 1 : 0))),
    rows: out,
  };
}
