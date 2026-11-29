import { describe, it, expect } from 'vitest';
import { weeklyToneYield, leadLagToneYield, responseMap, MIN_WEEKS } from './tone-yield';
import { addDays, type Item, type Obs } from './edge-signals';

// Deterministic pseudo-random normal
function rng(seed: number) {
  let s = seed;
  const u = () => { s = (s * 1664525 + 1013904223) % 4294967296; return (s + 0.5) / 4294967296; };
  return () => Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u());
}

const START = '2020-01-03'; // a Friday
const WEEKS = 160;

/** Weekly yields (one print per Friday) and one communication per week (the Wednesday before). */
function build(dY: number[], tone: number[]) {
  const yields: Obs[] = [];
  let level = 2;
  for (let t = 0; t <= WEEKS; t++) {
    if (t > 0) level += dY[t] / 100;
    yields.push({ date: addDays(START, 7 * t), value: level });
  }
  const items = tone.map((v, t) => ({
    bank: 'FED', source: 'Fed Speech', title: `Speech ${t}`, is_statistical: false,
    item_date: addDays(START, 7 * t - 2), net_score: v,
  })).filter((_, t) => t > 0) as Item[];
  return { yields, items, to: addDays(START, 7 * WEEKS) };
}

describe('tone vs 2-year yield', () => {
  it('weekly rows: yield change in bp and the mean tone of that week', () => {
    const dY = Array(WEEKS + 1).fill(10), tone = Array(WEEKS + 1).fill(0.2);
    const { yields, items, to } = build(dY, tone);
    const w = weeklyToneYield(items, 'FED', yields, START, to);
    expect(w[0]).toMatchObject({ date: addDays(START, 7), dYieldBp: 10, tone: 0.2, n: 1 });
    expect(weeklyToneYield(items, 'ECB', yields, START, to).every(x => x.tone == null)).toBe(true);
  });

  it('finds yields leading when tone follows the last two weeks of yield moves', () => {
    const g = rng(1);
    const dY = Array.from({ length: WEEKS + 1 }, () => 10 * g());
    const tone = dY.map((_, t) => (t >= 2 ? 0.01 * (dY[t - 1] + dY[t - 2]) : 0) + 0.05 * g());
    const { yields, items, to } = build(dY, tone);
    const r = leadLagToneYield(weeklyToneYield(items, 'FED', yields, START, to));
    expect(r.verdict).toBe('yields-lead');
    expect(r.before!).toBeGreaterThan(r.band!);
    expect(r.stable).toBe(true);
  });

  it('finds tone leading when yields follow what was said', () => {
    const g = rng(2);
    const tone = Array.from({ length: WEEKS + 1 }, () => 0.2 * g());
    const dY = tone.map((_, t) => (t >= 1 ? 40 * tone[t - 1] : 0) + 3 * g());
    const { yields, items, to } = build(dY, tone);
    const r = leadLagToneYield(weeklyToneYield(items, 'FED', yields, START, to));
    expect(r.verdict).toBe('tone-leads');
  });

  it('says so when there are too few weeks', () => {
    const g = rng(3);
    const dY = Array.from({ length: WEEKS + 1 }, () => 10 * g());
    const tone = dY.map(() => 0.1 * g());
    const { yields, items, to } = build(dY, tone);
    const short = weeklyToneYield(items, 'FED', yields, START, addDays(START, 7 * (MIN_WEEKS - 5)));
    expect(leadLagToneYield(short).verdict).toBe('too-little-data');
  });

  it('labels a week that leans against the prior yield move as pushback', () => {
    const g = rng(4);
    const dY = Array.from({ length: WEEKS + 1 }, () => 10 * g());
    const tone = dY.map((_, t) => (t >= 2 ? 0.01 * (dY[t - 1] + dY[t - 2]) : 0) + 0.02 * g());
    // week 100: yields jumped 40bp over the prior two weeks, yet the committee sounded clearly dovish
    dY[98] = 20; dY[99] = 20; tone[100] = -0.6;
    const { yields, items, to } = build(dY, tone);
    const m = responseMap(weeklyToneYield(items, 'FED', yields, START, to));
    const wk = m.weeks.find(w => w.date === addDays(START, 700))!;
    expect(wk.status).toBe('pushback');
    expect(wk.yieldBefore).toBeCloseTo(40, 5);
    expect(m.weeks.filter(w => w.status === 'followed').length).toBeGreaterThan(m.weeks.filter(w => w.status === 'pushback').length);
  });

  it('a long hawkish stretch with rising yields does not read as yields leading (tone against its own recent weeks)', () => {
    const g = rng(5);
    // regimes: hawkish and rising (weeks 40-99), dovish and falling (100-149); no week-to-week link
    const regime = (t: number) => (t >= 40 && t < 100 ? 1 : t >= 100 && t < 150 ? -1 : 0);
    const dY = Array.from({ length: WEEKS + 1 }, (_, t) => 6 * regime(t) + 6 * g());
    const tone = dY.map((_, t) => 0.25 * regime(t) + 0.05 * g());
    const { yields, items, to } = build(dY, tone);
    const w = weeklyToneYield(items, 'FED', yields, START, to);
    const r = leadLagToneYield(w);
    // the level of tone tracked the yield trend all along; read against recent weeks, earlier yield moves explain nothing
    expect(Math.abs(r.before!)).toBeLessThan(r.band!);
    expect(r.verdict).not.toBe('yields-lead');
    expect(r.halves).toHaveLength(2);
    // the first weeks have too little history for a shift
    expect(w[0].shift).toBeNull();
    expect(w[5].shift).not.toBeNull();
  });
});
