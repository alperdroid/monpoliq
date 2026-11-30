// ─────────────────────────────────────────────────────────────────────────────
// Euro-area data releases before the live Eurostat feed, rebuilt from Eurostat's database so the ECB
// data channel (and the published index) reaches back to 2017 like the communications. The series are
// the ones the live feed parses from Eurostat's release headlines (sentiment-analysis EU list), in the
// same units: HICP annual rate, unemployment rate, GDP and the monthly indicators as % change on the
// previous period. Scoring stays in sentiment-analysis (sv with the live EU thresholds).
// Two limits, stated where the rows are used: Eurostat serves today's (revised) figures, not the first
// release, and the release date is approximate (each series' usual delay after its reference period).
// Pure: URL building and JSON-stat parsing. Tested in tests/eurostat_history_test.ts.
// ─────────────────────────────────────────────────────────────────────────────

export interface EurostatSeries {
  /** stat_metric, as the live feed names it (and the key of its threshold in the EU list). */
  met: string;
  dataset: string;
  /** Filters selecting exactly one series. */
  query: string;
  /** Days from the start of the reference period to (just after) the usual first release. */
  lagDays: number;
}

export const EUROSTAT_SERIES: EurostatSeries[] = [
  // flash estimate at the turn of the month
  { met: 'HICP', dataset: 'prc_hicp_minr', query: 'geo=EA20&coicop18=TOTAL&unit=RCH_A', lagDays: 33 },
  // the euro area is EA21 in this dataset since Bulgaria joined (2026)
  { met: 'Unemployment', dataset: 'une_rt_m', query: 'geo=EA21&s_adj=SA&age=TOTAL&sex=T&unit=PC_ACT', lagDays: 63 },
  // preliminary flash about 30 days after the quarter
  { met: 'GDP', dataset: 'namq_10_gdp', query: 'geo=EA20&unit=CLV_PCH_PRE&s_adj=SCA&na_item=B1GQ', lagDays: 122 },
  { met: 'Ind Prod', dataset: 'sts_inpr_m', query: 'geo=EA20&nace_r2=B-D&s_adj=SCA&unit=PCH_PRE&indic_bt=PRD', lagDays: 77 },
  { met: 'PPI', dataset: 'sts_inppd_m', query: 'geo=EA20&nace_r2=B-E36&s_adj=NSA&unit=PCH_PRE&indic_bt=PRC_PRR_DOM', lagDays: 67 },
  { met: 'Retail', dataset: 'sts_trtu_m', query: 'geo=EA20&nace_r2=G47&s_adj=SCA&unit=PCH_PRE&indic_bt=VOL_SLS', lagDays: 67 },
  { met: 'Construction', dataset: 'sts_copr_m', query: 'geo=EA20&nace_r2=F&s_adj=SCA&unit=PCH_PRE&indic_bt=PRD', lagDays: 82 },
];

const API = 'https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data';

/** Query from `since` (YYYY-MM). */
export const eurostatUrl = (s: EurostatSeries, since: string) => `${API}/${s.dataset}?format=JSON&lang=EN&sinceTimePeriod=${since}&${s.query}`;
export const eurostatPage = (s: EurostatSeries) => `https://ec.europa.eu/eurostat/databrowser/view/${s.dataset}/default/table`;

export interface Observation { period: string; value: number }

/**
 * One series from a JSON-stat response: periods as the first day (YYYY-MM-01; quarters at their first
 * month), oldest first. Throws when the filters do not select exactly one series.
 */
export function parseJsonStat(json: any): Observation[] {
  const ids: string[] = json?.id ?? [], sizes: number[] = json?.size ?? [];
  const t = ids.indexOf('time');
  if (t < 0) throw new Error('no time dimension');
  const others = sizes.filter((_, k) => k !== t).reduce((a, b) => a * b, 1);
  if (others !== 1) throw new Error(`filters select ${others} series: ${ids.map((d, k) => `${d}=${sizes[k]}`).join(' ')}`);
  const index: Record<string, number> = json.dimension.time.category.index;
  const out: Observation[] = [];
  for (const [label, k] of Object.entries(index)) {
    const v = json.value?.[k] ?? json.value?.[String(k)];
    if (typeof v !== 'number' || !Number.isFinite(v)) continue;
    const q = label.match(/^(\d{4})-Q([1-4])$/), m = label.match(/^(\d{4})-(\d{2})$/);
    const period = q ? `${q[1]}-${String((+q[2] - 1) * 3 + 1).padStart(2, '0')}-01` : m ? `${m[1]}-${m[2]}-01` : null;
    if (period) out.push({ period, value: v });
  }
  return out.sort((a, b) => a.period.localeCompare(b.period));
}

/** Approximate release date: the reference period's first day plus the series' usual delay. */
export function approxRelease(period: string, lagDays: number): string {
  return new Date(new Date(period + 'T00:00:00Z').getTime() + lagDays * 86400000).toISOString().slice(0, 10);
}
