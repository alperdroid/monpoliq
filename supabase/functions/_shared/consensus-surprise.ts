// ─────────────────────────────────────────────────────────────────────────────
// Statistical Data Surprise
// How far a macro print deviated from what was expected: z = (actual − expected) / sigma, signed
// by whether a higher reading is hawkish or dovish for that metric.
//
// The expectation is measured, not recalled: the previous print of the same series, with sigma the
// typical size of that series' release-to-release changes (its last 12 changes, at least 4).
//
// The surprise is its own signal and does not change the stored score: the published index reads
// each release's LEVEL (central banks react to inflation against target, not only to surprises; a
// blend made persistently hot inflation look mild). The surprise is recorded in
// policy_dimensions.surprise and shown on Edge Signals ("Data surprise").
// ─────────────────────────────────────────────────────────────────────────────

export interface SurprisableItem {
  bank: string;
  item_date: string;
  title: string;
  is_statistical: boolean;
  net_score: number;
  label: string;
  reasons: string[];
  stat_metric: string | null;
  stat_value: number | null;
  stat_weight: number;
  policy_dimensions?: Record<string, unknown> | null;
}

/** A stored print of a series (sentiment_items: item_date, stat_metric, stat_value). */
export interface SeriesPoint { item_date: string; stat_metric: string | null; stat_value: number | null }

// Direction of the policy reaction: 'hh' = higher reading is hawkish,
// 'lh' = lower reading is hawkish (slack metrics).
const METRIC_DIRECTION: Record<string, 'hh' | 'lh'> = {
  CPI: 'hh', 'Core CPI': 'hh', HICP: 'hh', 'Core HICP': 'hh', PCE: 'hh', 'Core PCE': 'hh',
  PPI: 'hh', Wages: 'hh', 'Wage Growth': 'hh', 'Negotiated Wages': 'hh',
  GDP: 'hh', Retail: 'hh', PMI: 'hh', 'Industrial Production': 'hh', Payrolls: 'hh',
  Unemployment: 'lh', 'Jobless Claims': 'lh', Claims: 'lh', 'Credit Spread': 'lh',
};

export function directionFor(metric: string): 'hh' | 'lh' {
  if (METRIC_DIRECTION[metric]) return METRIC_DIRECTION[metric];
  const m = metric.toLowerCase();
  if (/unemploy|claims|slack|spread|vacan/.test(m)) return 'lh';
  return 'hh';
}

const MAX_CHANGES = 12, MIN_CHANGES = 4;

/**
 * Expected value and sigma for a print of `metric` on `date`, from earlier prints of the same series
 * (one per date, latest wins): expected = previous print; sigma = RMS of the last 12 changes.
 */
export function trendExpectation(series: SeriesPoint[], metric: string, date: string):
  { expected: number; sigma: number; n: number } | null {
  const byDate = new Map<string, number>();
  for (const p of series) {
    if (p.stat_metric !== metric || p.stat_value == null || !Number.isFinite(p.stat_value) || p.item_date >= date) continue;
    byDate.set(p.item_date, p.stat_value);
  }
  const prior = [...byDate.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(e => e[1]);
  if (prior.length < MIN_CHANGES + 1) return null;
  const recent = prior.slice(-(MAX_CHANGES + 1));
  const changes = recent.slice(1).map((v, i) => v - recent[i]);
  const sigma = Math.sqrt(changes.reduce((s, c) => s + c * c, 0) / changes.length);
  if (!(sigma > 1e-9)) return null;
  return { expected: prior[prior.length - 1], sigma, n: changes.length };
}

export interface Surprise { expected: number; sigma: number; n: number; z: number; score: number }

/** The surprise of `value` for `metric` on `date` against its own series' trend; null with too little history. */
export function surpriseOf(series: SeriesPoint[], metric: string, date: string, value: number): Surprise | null {
  const e = trendExpectation(series, metric, date);
  if (!e || !Number.isFinite(value)) return null;
  const z = (value - e.expected) / e.sigma;
  // tanh squash keeps extreme prints inside [-1, 1] with diminishing returns
  const score = Math.tanh(z / 2) * (directionFor(metric) === 'lh' ? -1 : 1);
  const r = (x: number) => Math.round(x * 1000) / 1000;
  return { expected: r(e.expected), sigma: r(e.sigma), n: e.n, z: Math.round(z * 100) / 100, score: r(score) };
}

/**
 * Records each statistical item's surprise against its own series' trend in policy_dimensions.surprise.
 * The score (the level) and the weight are left unchanged. `history` is the stored prints of the same
 * bank (the new items are added to it). Items whose series is too short get no surprise.
 */
export function applyTrendSurprise<T extends SurprisableItem>(items: T[], history: SeriesPoint[]): T[] {
  const series: SeriesPoint[] = [...history, ...items.filter(i => i.is_statistical)];
  let applied = 0, eligible = 0;
  for (const it of items) {
    if (!it.is_statistical || !it.stat_metric || it.stat_metric === 'Survey') continue;
    if (it.stat_value === null || !Number.isFinite(it.stat_value)) continue;
    if ((it.reasons || []).some(r => r.startsWith('duplicate:'))) continue;
    eligible++;
    const sp = surpriseOf(series, it.stat_metric, it.item_date, it.stat_value as number);
    if (!sp) continue;
    it.policy_dimensions = { ...(it.policy_dimensions || {}), surprise: { ...sp, against: 'previous print' } };
    applied++;
  }
  console.log(`surprise index: recorded ${applied}/${eligible} statistical surprises vs their own trend`);
  return items;
}
