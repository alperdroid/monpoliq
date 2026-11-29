// ─────────────────────────────────────────────────────────────────────────────
// Data surprise: how far the latest releases came in above or below their own recent trend.
// Its own signal, not part of the published index (which reads each release's level). Each economic
// series counts once, at its latest print in the window, weighted by importance, as in the index's
// data channel (MARKET_SERIES, the curve spread, left out). The expectation is the series' previous print and sigma its usual release-to-release
// change (surpriseOf, shared with the backend). No AI.
// ─────────────────────────────────────────────────────────────────────────────

import { surpriseOf, type SeriesPoint } from '../../supabase/functions/_shared/consensus-surprise';
import { MARKET_SERIES, statWeight } from '@/lib/scoring-weights';
import { addDays, type Item } from '@/lib/edge-signals';

export interface DataSurprisePrint {
  metric: string;
  date: string;
  value: number;
  expected: number;
  z: number;
  /** Signed hawkish (+) / dovish (−) surprise in [−1, 1]. */
  score: number;
  weight: number;
}

export interface DataSurprise {
  prints: DataSurprisePrint[];
  /** Importance-weighted mean of the prints' surprises; null when none can be measured. */
  index: number | null;
  /** The index at each month end, for the last `months` months. */
  history: { date: string; index: number | null }[];
}

type StatItem = Item & { stat_value?: number | null };

const r3 = (x: number) => Math.round(x * 1000) / 1000;

function surprisesAsOf(prints: StatItem[], series: SeriesPoint[], asOf: string, windowDays: number): DataSurprisePrint[] {
  const from = addDays(asOf, -windowDays);
  const latest = new Map<string, StatItem>();
  for (const p of prints) {
    if (p.item_date <= from || p.item_date > asOf) continue;
    const prev = latest.get(p.stat_metric!);
    if (!prev || p.item_date > prev.item_date) latest.set(p.stat_metric!, p);
  }
  const out: DataSurprisePrint[] = [];
  for (const p of latest.values()) {
    const sp = surpriseOf(series, p.stat_metric!, p.item_date, p.stat_value as number);
    if (!sp) continue;
    out.push({ metric: p.stat_metric!, date: p.item_date, value: p.stat_value as number, expected: sp.expected, z: sp.z, score: sp.score, weight: statWeight(p) });
  }
  return out.sort((a, b) => Math.abs(b.score) * b.weight - Math.abs(a.score) * a.weight);
}

const indexOf = (ps: DataSurprisePrint[]) => {
  const den = ps.reduce((s, p) => s + p.weight, 0);
  return den ? r3(ps.reduce((s, p) => s + p.score * p.weight, 0) / den) : null;
};

export function dataSurprise(items: Item[], bank: 'FED' | 'ECB', asOf: string, windowDays = 60, months = 12): DataSurprise {
  const prints = (items as StatItem[]).filter(i => i.bank === bank && i.is_statistical && i.stat_metric && i.stat_metric !== 'Survey'
    && !MARKET_SERIES.includes(i.stat_metric) && i.stat_value != null && Number.isFinite(i.stat_value));
  const series: SeriesPoint[] = prints.map(p => ({ item_date: p.item_date, stat_metric: p.stat_metric ?? null, stat_value: p.stat_value ?? null }));
  const now = surprisesAsOf(prints, series, asOf, windowDays);
  const history: DataSurprise['history'] = [];
  for (let m = months - 1; m >= 0; m--) {
    const d = new Date(asOf + 'T00:00:00Z');
    const end = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - m + 1, 0)).toISOString().slice(0, 10);
    const date = end > asOf ? asOf : end;
    history.push({ date, index: indexOf(surprisesAsOf(prints, series, date, windowDays)) });
  }
  return { prints: now, index: indexOf(now), history };
}
