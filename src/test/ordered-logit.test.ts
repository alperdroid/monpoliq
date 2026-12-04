import { describe, it, expect } from 'vitest';
import { fitOrdered, predictOrdered, type Ordered } from '@/lib/ordered-logit';

// one input: cuts below −1, hikes above +1, holds between (with some overlap)
const xs = Array.from({ length: 120 }, (_, i) => -3 + (6 * i) / 119);
const ys = xs.map((x, i) => ((x + 0.3 * Math.sin(i * 7.1)) < -1 ? 0 : (x + 0.3 * Math.sin(i * 7.1)) > 1 ? 2 : 1) as Ordered);

describe('ordered logit', () => {
  const m = fitOrdered(xs.map(x => [x]), ys);
  it('gives probabilities that add up to one', () => {
    for (const x of [-3, -1, 0, 1, 3]) { const p = predictOrdered(m, [x]); expect(p.cut + p.hold + p.hike).toBeCloseTo(1, 2); }
  });
  it('reads the order: cuts low, holds in the middle, hikes high', () => {
    const lo = predictOrdered(m, [-2.5]), mid = predictOrdered(m, [0]), hi = predictOrdered(m, [2.5]);
    expect(lo.cut).toBeGreaterThan(0.8); expect(mid.hold).toBeGreaterThan(0.8); expect(hi.hike).toBeGreaterThan(0.8);
    expect(m.theta[1]).toBeGreaterThan(m.theta[0]);
  });
  it('the odds of a hike rise with the input', () => {
    const p = [-2, -1, 0, 1, 2].map(x => predictOrdered(m, [x]).hike);
    p.slice(1).forEach((v, i) => expect(v).toBeGreaterThanOrEqual(p[i]));
  });
  it('stays finite when a class never happened in the training rows', () => {
    const only = fitOrdered(xs.map(x => [x]), xs.map(x => (x > 0 ? 2 : 1) as Ordered));
    const p = predictOrdered(only, [-3]);
    expect(Number.isFinite(only.theta[0]) && Number.isFinite(only.theta[1])).toBe(true);
    expect(p.cut).toBeLessThan(0.2);
  });
});
