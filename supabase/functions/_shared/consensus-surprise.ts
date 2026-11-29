// ─────────────────────────────────────────────────────────────────────────────
// Statistical Data Surprise Index
// A macro print only moves policy expectations to the extent it deviates from
// what was already expected. Statistical items are re-scored as a standardized
// surprise: z = (actual − expected) / sigma, signed by whether a higher reading
// is hawkish or dovish for that metric.
//
// The expectation is measured, not recalled: the previous print of the same
// series, with sigma the typical size of that series' release-to-release
// changes (its last 12 changes, at least 4). An AI model's recollection of
// survey consensus was used before; it could invent figures and is no longer
// used. Same blend as before: score = 0.35 · level + 0.65 · surprise.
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

/**
 * Re-scores statistical items as standardized surprises against their own series' trend.
 * `history` is the stored prints of the same bank (the new items are added to it). Items whose
 * series is too short keep their level score.
 */
export function applyTrendSurprise<T extends SurprisableItem>(items: T[], history: SeriesPoint[]): T[] {
  const series: SeriesPoint[] = [...history, ...items.filter(i => i.is_statistical)];
  let applied = 0, eligible = 0;
  for (const it of items) {
    if (!it.is_statistical || !it.stat_metric || it.stat_metric === 'Survey') continue;
    if (it.stat_value === null || !Number.isFinite(it.stat_value)) continue;
    if ((it.reasons || []).some(r => r.startsWith('duplicate:'))) continue;
    eligible++;
    const e = trendExpectation(series, it.stat_metric, it.item_date);
    if (!e) continue;
    const actual = it.stat_value as number;
    const dir = directionFor(it.stat_metric);
    const z = (actual - e.expected) / e.sigma;
    // tanh squash keeps extreme prints inside [-1, 1] with diminishing returns
    const surprise = Math.tanh(z / 2) * (dir === 'lh' ? -1 : 1);
    const blended = 0.35 * it.net_score + 0.65 * surprise;
    const score = Math.round(Math.max(-1, Math.min(1, blended)) * 1000) / 1000;
    it.net_score = score;
    it.label = score > 0.1 ? 'hawkish' : score < -0.1 ? 'dovish' : 'neutral';
    const r = (x: number) => Math.round(x * 1000) / 1000;
    it.reasons = [
      ...(it.reasons || []).filter(x => !x.startsWith('surprise:')),
      `surprise: actual ${actual} vs previous ${r(e.expected)} (z=${Math.round(z * 100) / 100}, sigma=${r(e.sigma)} from ${e.n} changes)`,
    ];
    // A large surprise is a more reliable policy signal than a routine print.
    const conviction = Math.min(1.5, 1 + Math.abs(z) / 4);
    it.stat_weight = Math.round(Math.max(0.5, (it.stat_weight || 1) * conviction) * 100) / 100;
    applied++;
  }
  console.log(`surprise index: re-scored ${applied}/${eligible} statistical items vs their own trend`);
  return items;
}
