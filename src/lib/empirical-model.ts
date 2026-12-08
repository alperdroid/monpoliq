// ─────────────────────────────────────────────────────────────────────────────
// Fitted decision models, no AI: P(hike) and P(cut) at a meeting from what was known the day before,
// fitted on every recorded decision since 2017 (POLICY_CALENDAR, both banks pooled). Two L2-regularised
// logistic regressions per model on standardised inputs; P(hold) is the remainder. Two models, kept apart:
//   ours     the published index (headline: words and data, as on the Dashboard), the direction of the last move and the
//            recent rate moves (the realized-action anchor, 180 days, 60-day half-life) as an input of their own. This is
//            the app's own call. Dec 2026, owner: the anchor left the index; as its own input the record went 0.347 (anchor
//            inside the index) → 0.323 Brier, 112 → 117 of 143 right, better in 2018–22 and 2023–26 (t −1.79); without it
//            anywhere, 0.383.
//   market   the 6-month market rate minus the policy rate (Fed: mid of the target range; ECB: deposit
//            rate), turned into odds the same way. What markets price, not our forecast; left out when
//            the rates could not be loaded.
// Where they disagree is the signal to watch; the record of who was right when they did is kept.
// Judged walk-forward: every meeting from 2018 (2017 is the first year to learn from) is predicted by a
// model fitted only on the meetings before it, so the reported score is what it would have said at the time.
// Tried Dec 2026, not adopted: the owner's inflation study's 3-month forecast change (bondpredictor, real-time median of 16
// models) added to the market measure: Brier 0.278 → 0.238, t −2.08, but all in 2023 and with the wrong sign (a forecast of
// falling inflation raised the odds of a hike: the banks kept hiking past the peak); a plain AR forecast does as well.
// ─────────────────────────────────────────────────────────────────────────────

import { publishedIndex, policyActionAnchor } from '@/lib/scoring-weights';
import { addDays, valueAt, type Item, type Obs } from '@/lib/edge-signals';
import { brier, actionOf, argmax, type Action, type Probs } from '@/lib/track-record';
import { POLICY_CALENDAR, policyRateOn } from '@/data/meeting-schedule';

type Bank = 'FED' | 'ECB';
export type ShortRates = Record<Bank, Obs[]>;

export interface MeetingRow {
  bank: Bank;
  date: string;
  x: number[];
  outcome: Action | null;    // null for an undecided meeting
}

/** What was known the day before a meeting. */
export interface MeetingInputs {
  bank: Bank;
  date: string;
  outcome: Action | null;
  /** The published index (headline) as it stood the day before. */
  headline: number;
  /** Direction of the previous decision: +1 hike, −1 cut, 0 hold. */
  lastMove: number;
  /** Recent rate moves as the day before (realized-action anchor: ±0.45 per 25bp, 60-day half-life, 180 days, ±0.70). */
  anchor: number;
  /** 6-month rate minus the policy rate (%), or null without rates. */
  shortRate: number | null;
}

/** Policy rate the market compares with: the Fed's target-range midpoint, the ECB's deposit rate. */
export const policyLevel = (bank: Bank, date: string) => policyRateOn(bank, date) - (bank === 'FED' ? 0.125 : 0);

/** True when both banks' 6-month series start before the first meeting in the calendar. */
export function ratesCover(rates: ShortRates | null | undefined): rates is ShortRates {
  const first = POLICY_CALENDAR[0]?.date ?? '0000';
  return !!rates && (['FED', 'ECB'] as const).every(b => rates[b]?.length > 0 && rates[b][0].date < first);
}

/** Inputs of a meeting as known the day before it (items dated before the meeting only). */
export function meetingInputs(items: Item[], bank: Bank, meeting: { date: string; bps?: number }, rates: ShortRates | null = null): MeetingInputs {
  const asOf = addDays(meeting.date, -1);
  const known = items.filter(i => i.bank === bank && i.item_date <= asOf);
  const idx = publishedIndex(known, bank, new Date(asOf + 'T23:59:59Z'));
  let prev: number | null = null;
  for (const m of POLICY_CALENDAR) {
    if (m.date >= meeting.date) break;
    if (m.bank === bank && typeof m.bps === 'number') prev = m.bps;
  }
  const r = rates ? valueAt(rates[bank], asOf) : null;
  return {
    bank, date: meeting.date, outcome: typeof meeting.bps === 'number' ? actionOf(meeting.bps) : null,
    headline: idx.avg, lastMove: prev == null ? 0 : Math.sign(prev),
    anchor: policyActionAnchor(bank, new Date(asOf + 'T23:59:59Z')).score,
    shortRate: r == null ? null : Math.round((r - policyLevel(bank, asOf)) * 1000) / 1000,
  };
}

export const ourRow = (m: MeetingInputs): MeetingRow => ({ bank: m.bank, date: m.date, outcome: m.outcome, x: [m.lastMove, m.headline, m.anchor] });
export const marketRow = (m: MeetingInputs): MeetingRow => ({ bank: m.bank, date: m.date, outcome: m.outcome, x: [m.shortRate ?? 0] });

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
  rows: { bank: string; date: string; outcome: Action; probs: Probs; brier: number; hit: boolean }[];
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
    const probs = predictDecision(fitDecisionModel(train, lambda), r.x);
    out.push({ bank: r.bank, date: r.date, outcome: r.outcome!, probs, brier: brier(probs, r.outcome!), hit: argmax(probs) === r.outcome });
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

export interface Disagreement {
  /** Meetings where the two models' most likely outcomes differed. */
  n: number;
  oursRight: number;
  marketRight: number;
  rows: { bank: string; date: string; outcome: Action; ours: Action; market: Action }[];
}

/** Walk-forward meetings where our model and the market-implied one picked different outcomes, and who was right. */
export function disagreements(ours: Evaluation, market: Evaluation): Disagreement {
  const rows: Disagreement['rows'] = [];
  for (const o of ours.rows) {
    const m = market.rows.find(x => x.bank === o.bank && x.date === o.date);
    if (!m) continue;
    const a = argmax(o.probs), b = argmax(m.probs);
    if (a !== b) rows.push({ bank: o.bank, date: o.date, outcome: o.outcome, ours: a, market: b });
  }
  return { n: rows.length, oursRight: rows.filter(r => r.ours === r.outcome).length, marketRight: rows.filter(r => r.market === r.outcome).length, rows };
}

export interface NextCall { bank: Bank; date: string; probs: Probs }
export interface ModelView { evaluation: Evaluation; next: NextCall[] }
export interface FittedOutlook {
  /** Our model: the published index and the last move. */
  ours: ModelView;
  /** Market-implied: the 6-month rate; null when the rates could not be loaded. */
  market: ModelView | null;
  disagreement: Disagreement | null;
  /** Decided meetings the final fits use. */
  fittedOn: number;
}

/** Fit both models on every decided meeting since 2017, judge them walk-forward, and call each bank's next meeting. */
export function fittedOutlook(allItems: unknown[], rates: ShortRates | null, today = new Date().toISOString().slice(0, 10)): FittedOutlook {
  const items = allItems as Item[];
  const r = ratesCover(rates) ? rates : null;
  const decided = POLICY_CALENDAR.filter(m => typeof m.bps === 'number').map(m => meetingInputs(items, m.bank, m, r));
  const upcoming = (['FED', 'ECB'] as const).flatMap(b => {
    const m = POLICY_CALENDAR.find(x => x.bank === b && x.date > today && typeof x.bps !== 'number');
    return m ? [meetingInputs(items, b, m, r)] : [];
  });
  const view = (toRow: (m: MeetingInputs) => MeetingRow): ModelView => {
    const rows = decided.map(toRow);
    const model = fitDecisionModel(rows);
    return { evaluation: walkForward(rows), next: upcoming.map(m => ({ bank: m.bank, date: m.date, probs: predictDecision(model, toRow(m).x) })) };
  };
  const ours = view(ourRow);
  const market = r ? view(marketRow) : null;
  return { ours, market, disagreement: market ? disagreements(ours.evaluation, market.evaluation) : null, fittedOn: decided.length };
}
