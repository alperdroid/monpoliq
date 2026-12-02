// ─────────────────────────────────────────────────────────────────────────────
// Real market data: published rates only, never a model's recall.
//   FED: FRED (API key FRED_API_KEY): effective fed funds (DFF), target range (DFEDTARL/U),
//        3M and 6M T-bills (DTB3, DTB6), 1Y and 2Y Treasury constant maturity (DGS1, DGS2).
//   ECB: ECB Data Portal (no key): €STR (EST), deposit facility rate (FM ... DFR),
//        euro-area AAA government spot curve 3M/6M/1Y/2Y (YC ... SR_*).
// Bills and AAA yields are not OIS: they carry a term/credit premium over the overnight rate, so
// levels sit somewhat above pure rate expectations. Day-to-day CHANGES are clean pricing signals.
// ─────────────────────────────────────────────────────────────────────────────

import { EUROSTAT_SERIES, eurostatUrl, parseJsonStat } from './eurostat-history.ts';

export interface Obs { date: string; value: number }
export type Tenor = 'Spot' | '3M' | '6M' | '1Y' | '2Y';
export const TENOR_DAYS: Record<Tenor, number> = { Spot: 1, '3M': 91, '6M': 182, '1Y': 365, '2Y': 730 };

export interface SeriesSpec { tenor: Tenor; id: string; source: 'FRED' | 'ECB'; label: string }

export const CURVE_SERIES: Record<'FED' | 'ECB', SeriesSpec[]> = {
  FED: [
    { tenor: 'Spot', id: 'DFF', source: 'FRED', label: 'Effective fed funds rate' },
    { tenor: '3M', id: 'DTB3', source: 'FRED', label: '3-month T-bill' },
    { tenor: '6M', id: 'DTB6', source: 'FRED', label: '6-month T-bill' },
    { tenor: '1Y', id: 'DGS1', source: 'FRED', label: '1-year Treasury' },
    { tenor: '2Y', id: 'DGS2', source: 'FRED', label: '2-year Treasury' },
  ],
  ECB: [
    { tenor: 'Spot', id: 'EST/B.EU000A2X2A25.WT', source: 'ECB', label: '€STR' },
    { tenor: '3M', id: 'YC/B.U2.EUR.4F.G_N_A.SV_C_YM.SR_3M', source: 'ECB', label: 'AAA euro govt 3M' },
    { tenor: '6M', id: 'YC/B.U2.EUR.4F.G_N_A.SV_C_YM.SR_6M', source: 'ECB', label: 'AAA euro govt 6M' },
    { tenor: '1Y', id: 'YC/B.U2.EUR.4F.G_N_A.SV_C_YM.SR_1Y', source: 'ECB', label: 'AAA euro govt 1Y' },
    { tenor: '2Y', id: 'YC/B.U2.EUR.4F.G_N_A.SV_C_YM.SR_2Y', source: 'ECB', label: 'AAA euro govt 2Y' },
  ],
};

/**
 * Euribor, monthly averages (ECB Data Portal): with the AAA 2-year rate, the market benchmark the ECB's
 * 6-month edge signal has to beat (it priced the ECB path 6 months out better than the AAA bills).
 */
export const EURIBOR_SERIES: SeriesSpec[] = [
  { tenor: '6M', id: 'FM/M.U2.EUR.RT.MM.EURIBOR6MD_.HSTA', source: 'ECB', label: 'Euribor 6M, monthly average' },
  { tenor: '1Y', id: 'FM/M.U2.EUR.RT.MM.EURIBOR1YD_.HSTA', source: 'ECB', label: 'Euribor 1Y, monthly average' },
];

/** Monthly observations ("YYYY-MM") dated at the month's last day, when its average is complete; others unchanged. */
export function atMonthEnd(obs: Obs[]): Obs[] {
  return obs.map(o => {
    const m = o.date.match(/^(\d{4})-(\d{2})$/);
    return m ? { date: new Date(Date.UTC(+m[1], +m[2], 0)).toISOString().slice(0, 10), value: o.value } : o;
  });
}

/** The policy rate itself (Fed: upper bound of the target range; ECB: deposit facility rate). */
export const POLICY_SERIES: Record<'FED' | 'ECB', SeriesSpec> = {
  FED: { tenor: 'Spot', id: 'DFEDTARU', source: 'FRED', label: 'Fed funds target, upper bound' },
  ECB: { tenor: 'Spot', id: 'FM/D.U2.EUR.4F.KR.DFR.LEV', source: 'ECB', label: 'ECB deposit facility rate' },
};

// ── Parsers (pure; tested in tests/market_data_test.ts) ──

/** FRED /series/observations JSON → observations, oldest first, missing values ('.') dropped. */
export function parseFredJson(json: any): Obs[] {
  const out: Obs[] = [];
  for (const o of json?.observations ?? []) {
    const v = parseFloat(o.value);
    if (o.value !== '.' && Number.isFinite(v)) out.push({ date: o.date, value: v });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/** FRED public graph CSV (fredgraph.csv?id=X) → observations; '.' or empty values dropped. */
export function parseFredCsv(csv: string): Obs[] {
  const out: Obs[] = [];
  for (const line of csv.trim().split(/\r?\n/).slice(1)) {
    const [date, raw] = line.split(',');
    const v = parseFloat(raw);
    if (/^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(v)) out.push({ date, value: v });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/** ECB Data Portal csvdata (detail=dataonly) → observations, oldest first. */
export function parseEcbCsv(csv: string): Obs[] {
  const lines = csv.trim().split(/\r?\n/);
  if (lines.length < 2) return [];
  const head = lines[0].split(',');
  const di = head.indexOf('TIME_PERIOD'), vi = head.indexOf('OBS_VALUE');
  if (di < 0 || vi < 0) return [];
  const out: Obs[] = [];
  for (const line of lines.slice(1)) {
    const f = line.split(',');
    const v = parseFloat(f[vi]);
    if (f[di] && Number.isFinite(v)) out.push({ date: f[di], value: v });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

// ── Fetchers ──

export async function fetchSeries(spec: SeriesSpec, start: string, fredKey?: string): Promise<Obs[]> {
  try {
    if (spec.source === 'FRED') {
      if (fredKey) {
        const r = await fetch(`https://api.stlouisfed.org/fred/series/observations?series_id=${spec.id}&api_key=${fredKey}&file_type=json&observation_start=${start}`);
        if (r.ok) { const obs = parseFredJson(await r.json()); if (obs.length) return obs; }
      }
      // no key, or the API failed: FRED's public CSV of the same series
      const r = await fetch(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${spec.id}&cosd=${start}`);
      return r.ok ? parseFredCsv(await r.text()) : [];
    }
    const r = await fetch(`https://data-api.ecb.europa.eu/service/data/${spec.id}?startPeriod=${start}&format=csvdata&detail=dataonly`);
    return r.ok ? parseEcbCsv(await r.text()) : [];
  } catch (e) {
    console.log(`market data ${spec.id} unavailable:`, e instanceof Error ? e.message : e);
    return [];
  }
}

/**
 * Euro-area HICP inflation (annual rate, monthly): the ECB's series, continued from Eurostat for the months it does not
 * have (it ends in 2025, before Bulgaria's entry). Not a market rate: the policy-rule corners' inflation input.
 */
export async function euroHicp(start = '1998-01'): Promise<Obs[]> {
  const ecbObs = await fetchSeries({ tenor: 'Spot', id: 'ICP/M.U2.N.000000.4.ANR', source: 'ECB', label: 'HICP' }, start);
  const last = ecbObs.map(o => o.date.slice(0, 7)).sort().pop() ?? '0000-00';
  try {
    const spec = EUROSTAT_SERIES.find(s => s.met === 'HICP')!;
    const r = await fetch(eurostatUrl(spec, last));
    if (r.ok) {
      const more = parseJsonStat(await r.json()).filter(o => o.period.slice(0, 7) > last).map(o => ({ date: o.period.slice(0, 7), value: o.value }));
      return [...ecbObs, ...more];
    }
  } catch (e) { console.log('Eurostat HICP unavailable:', e instanceof Error ? e.message : e); }
  return ecbObs;
}

export interface CurvePoint { tenor: Tenor; rate: number | null; date: string | null; series: string; label: string }
export interface MarketCurve {
  bank: 'FED' | 'ECB';
  policy_rate: number | null;
  policy_date: string | null;
  points: CurvePoint[];
  /** Full daily history per tenor over the requested window, for change-based signals. */
  history: Record<Tenor, Obs[]>;
}

/** Latest value of each tenor plus its history since `start`. */
export async function fetchCurve(bank: 'FED' | 'ECB', start: string, fredKey?: string): Promise<MarketCurve> {
  const [policy, ...series] = await Promise.all([
    fetchSeries(POLICY_SERIES[bank], start, fredKey),
    ...CURVE_SERIES[bank].map(s => fetchSeries(s, start, fredKey)),
  ]);
  const history = {} as Record<Tenor, Obs[]>;
  const points = CURVE_SERIES[bank].map((s, i) => {
    history[s.tenor] = series[i];
    const last = series[i][series[i].length - 1];
    return { tenor: s.tenor, rate: last?.value ?? null, date: last?.date ?? null, series: `${s.source}:${s.id}`, label: s.label };
  });
  const lastPolicy = policy[policy.length - 1];
  return { bank, policy_rate: lastPolicy?.value ?? null, policy_date: lastPolicy?.date ?? null, points, history };
}

/**
 * Average policy rate expected over `days` if the only change is `deltaBp` at a meeting `daysToMeeting` away
 * (a flat path after it). Compares like for like with a spot yield of that maturity.
 */
export function averagePathRate(current: number, deltaBp: number, daysToMeeting: number, days: number): number {
  const after = Math.max(0, days - Math.max(0, daysToMeeting));
  return current + (deltaBp / 100) * (after / days);
}

/** Value on or before `date` (last observation not after it), or null. */
export function valueAt(obs: Obs[], date: string): number | null {
  let v: number | null = null;
  for (const o of obs) { if (o.date > date) break; v = o.value; }
  return v;
}

/** Change in basis points between the observation on/before `from` and the one on/before `to`. */
export function changeBp(obs: Obs[], from: string, to: string): number | null {
  const a = valueAt(obs, from), b = valueAt(obs, to);
  return a == null || b == null ? null : Math.round((b - a) * 1000) / 10;
}

export interface CurveComparison {
  horizon: Tenor;
  /** Published market yield at this maturity (%). */
  ois_rate: number | null;
  /** Average overnight rate implied by the model: its expected move at the next meeting, flat after (%). */
  model_rate: number | null;
  /** Market minus model, basis points (+ = market more hawkish than the model). */
  gap_bp: number | null;
}

/**
 * Line the market curve up against the model's next-meeting expectation.
 * Expected move = 25bp × (P(hike) − P(cut)); both lines start from the current overnight rate.
 */
export function compareWithModel(
  curve: MarketCurve,
  probs: { hike: number; cut: number } | null,
  daysToMeeting: number,
): CurveComparison[] {
  const spot = curve.points.find(p => p.tenor === 'Spot')?.rate ?? curve.policy_rate;
  const deltaBp = probs ? 25 * ((probs.hike || 0) - (probs.cut || 0)) : null;
  return curve.points.map(p => {
    const model = spot == null || deltaBp == null ? null
      : Math.round(averagePathRate(spot, deltaBp, daysToMeeting, TENOR_DAYS[p.tenor]) * 1000) / 1000;
    const market = p.rate == null ? null : Math.round(p.rate * 1000) / 1000;
    return { horizon: p.tenor, ois_rate: market, model_rate: model,
      gap_bp: market == null || model == null ? null : Math.round((market - model) * 1000) / 10 };
  });
}
