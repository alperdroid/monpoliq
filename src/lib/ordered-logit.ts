// Ordered logit (proportional odds) for cut < hold < hike: one set of slopes, two cut points.
//   P(cut) = σ(θ0 − β·z),  P(cut or hold) = σ(θ1 − β·z),  θ1 > θ0
// Inputs are standardised on the training rows and the slopes carry an L2 penalty (λ), as in the logits of
// empirical-model.ts; the cut points get a very light one so a class missing from the training rows stays finite.
// Fitted by Newton's method (Hessian by differences of the exact gradient) with backtracking: a few iterations.
import type { Probs } from '@/lib/track-record';

export type Ordered = 0 | 1 | 2;   // cut, hold, hike

const sig = (v: number) => 1 / (1 + Math.exp(-v));

function solve(A: number[][], b: number[]): number[] | null {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let q = c; q <= n; q++) M[r][q] -= f * M[c][q]; }
  }
  return M.map((r, i) => r[n] / r[i]);
}

export interface OrderedModel { theta: [number, number]; beta: number[]; mean: number[]; sd: number[] }

export function fitOrdered(X: number[][], y: Ordered[], lambda = 1): OrderedModel {
  const n = X.length, k = X[0]?.length ?? 0;
  const mean = Array.from({ length: k }, (_, j) => X.reduce((s, r) => s + r[j], 0) / n);
  const sd = Array.from({ length: k }, (_, j) => Math.sqrt(X.reduce((s, r) => s + (r[j] - mean[j]) ** 2, 0) / n) || 1);
  const Z = X.map(r => r.map((v, j) => (v - mean[j]) / sd[j]));
  const share = (f: (v: Ordered) => boolean, add: number) => (y.filter(f).length + add) / (n + 1.5);
  const c0 = share(v => v === 0, 0.5), c1 = share(v => v <= 1, 1);
  const logit = (p: number) => Math.log(p / (1 - p));
  // parameters: θ0, θ1, β
  let p = [logit(c0), Math.max(logit(c0) + 1e-3, logit(c1)), ...new Array(k).fill(0)];
  const ridgeTheta = 1e-3;
  const loss = (q: number[]) => {
    const [t0, t1] = q;
    if (!(t1 > t0)) return Infinity;
    let L = (lambda / 2) * q.slice(2).reduce((s, v) => s + v * v, 0) + (ridgeTheta / 2) * (t0 * t0 + t1 * t1);
    Z.forEach((z, i) => {
      const eta = z.reduce((s, v, j) => s + v * q[2 + j], 0), s0 = sig(t0 - eta), s1 = sig(t1 - eta);
      L -= Math.log(Math.max(1e-12, y[i] === 0 ? s0 : y[i] === 2 ? 1 - s1 : s1 - s0));
    });
    return L;
  };
  const grad = (q: number[]) => {
    const [t0, t1] = q;
    const g = [ridgeTheta * t0, ridgeTheta * t1, ...q.slice(2).map(v => lambda * v)];
    Z.forEach((z, i) => {
      const eta = z.reduce((s, v, j) => s + v * q[2 + j], 0), s0 = sig(t0 - eta), s1 = sig(t1 - eta);
      let d0 = 0, d1 = 0;   // dL/d(θ0 − η), dL/d(θ1 − η)
      if (y[i] === 0) d0 = -(1 - s0);
      else if (y[i] === 2) d1 = s1;
      else { const D = Math.max(1e-12, s1 - s0); d1 = -s1 * (1 - s1) / D; d0 = s0 * (1 - s0) / D; }
      g[0] += d0; g[1] += d1;
      z.forEach((v, j) => (g[2 + j] -= (d0 + d1) * v));
    });
    return g;
  };
  let f = loss(p);
  for (let it = 0; it < 50; it++) {
    const g = grad(p);
    const h = 1e-5;
    const H = p.map((_, a) => { const q = [...p]; q[a] += h; const ga = grad(q); return ga.map((v, b) => (v - g[b]) / h); });
    const Hs = H.map((r, a) => r.map((v, b) => (v + H[b][a]) / 2));
    const step = solve(Hs, g) ?? g;
    let t = 1, next = p, fn = f;
    for (let bt = 0; bt < 40; bt++, t /= 2) {
      next = p.map((v, j) => v - t * step[j]);
      fn = loss(next);
      if (fn < f) break;
    }
    if (!(fn < f)) break;
    const done = f - fn < 1e-10;
    p = next; f = fn;
    if (done) break;
  }
  return { theta: [p[0], p[1]], beta: p.slice(2), mean, sd };
}

export function predictOrdered(m: OrderedModel, x: number[]): Probs {
  const eta = x.reduce((s, v, j) => s + ((v - m.mean[j]) / m.sd[j]) * m.beta[j], 0);
  const cut = sig(m.theta[0] - eta), hike = 1 - sig(m.theta[1] - eta);
  const r = (v: number) => Math.round(v * 1000) / 1000;
  return { cut: r(cut), hike: r(hike), hold: r(1 - cut - hike) };
}
