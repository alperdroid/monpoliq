// ─────────────────────────────────────────────────────────────────────────────
// Data change: how the latest release of each economic series differs from that series' previous
// release, in units of its usual release-to-release change. Not a surprise against forecasts: no
// consensus figures are used. Its own signal, not part of the published index (which reads each
// release's level). Each economic series counts once, at its latest print in the window, weighted by
// importance, as in the index's data channel. The arithmetic is surpriseOf in the backend's
// _shared/consensus-surprise.ts (named before this was clear; the stored field is policy_dimensions.surprise). No AI.
// ─────────────────────────────────────────────────────────────────────────────

import { surpriseOf, type SeriesPoint } from '../../supabase/functions/_shared/consensus-surprise';
import { MARKET_SERIES, statWeight } from '@/lib/scoring-weights';
import { addDays, type Item } from '@/lib/edge-signals';

export interface DataChangePrint {
  metric: string;
  date: string;
  value: number;
  expected: number;
  z: number;
  /** Signed hawkish (+) / dovish (−) change score in [−1, 1]. */
  score: number;
  weight: number;
}

export interface DataChange {
  prints: DataChangePrint[];
  /** Importance-weighted mean of the prints' change scores; null when none can be measured. */
  index: number | null;
  /** The index at each month end, for the last `months` months. */
  history: { date: string; index: number | null }[];
}

type StatItem = Item & { stat_value?: number | null };

const r3 = (x: number) => Math.round(x * 1000) / 1000;

function changesAsOf(prints: StatItem[], series: SeriesPoint[], asOf: string, windowDays: number): DataChangePrint[] {
  const from = addDays(asOf, -windowDays);
  const latest = new Map<string, StatItem>();
  for (const p of prints) {
    if (p.item_date <= from || p.item_date > asOf) continue;
    const prev = latest.get(p.stat_metric!);
    if (!prev || p.item_date > prev.item_date) latest.set(p.stat_metric!, p);
  }
  const out: DataChangePrint[] = [];
  for (const p of latest.values()) {
    const sp = surpriseOf(series, p.stat_metric!, p.item_date, p.stat_value as number);
    if (!sp) continue;
    out.push({ metric: p.stat_metric!, date: p.item_date, value: p.stat_value as number, expected: sp.expected, z: sp.z, score: sp.score, weight: statWeight(p) });
  }
  return out.sort((a, b) => Math.abs(b.score) * b.weight - Math.abs(a.score) * a.weight);
}

const indexOf = (ps: DataChangePrint[]) => {
  const den = ps.reduce((s, p) => s + p.weight, 0);
  return den ? r3(ps.reduce((s, p) => s + p.score * p.weight, 0) / den) : null;
};

export function dataChange(items: Item[], bank: 'FED' | 'ECB', asOf: string, windowDays = 60, months = 12): DataChange {
  const prints = (items as StatItem[]).filter(i => i.bank === bank && i.is_statistical && i.stat_metric && i.stat_metric !== 'Survey'
    && !MARKET_SERIES.includes(i.stat_metric) && i.stat_value != null && Number.isFinite(i.stat_value));
  const series: SeriesPoint[] = prints.map(p => ({ item_date: p.item_date, stat_metric: p.stat_metric ?? null, stat_value: p.stat_value ?? null }));
  const now = changesAsOf(prints, series, asOf, windowDays);
  const history: DataChange['history'] = [];
  for (let m = months - 1; m >= 0; m--) {
    const d = new Date(asOf + 'T00:00:00Z');
    const end = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - m + 1, 0)).toISOString().slice(0, 10);
    const date = end > asOf ? asOf : end;
    history.push({ date, index: indexOf(changesAsOf(prints, series, date, windowDays)) });
  }
  return { prints: now, index: indexOf(now), history };
}
