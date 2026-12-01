// ─────────────────────────────────────────────────────────────────────────────
// Browser fallback for the market-history edge function, used only when it cannot be reached (or an
// older deployment lacks the series): the 6-month rates the fitted decision model reads. Same published
// data, read directly from sources that allow browser requests (no AI, nothing estimated):
//   Fed: US Treasury daily par yield curve, 6-month (FRED's DGS6MO; the backend uses the 6-month bill
//        rate DTB6, a few bp apart, and a fit takes one or the other for a bank, never both)
//   ECB: ECB Data Portal, AAA euro-area government spot curve, 6-month (YC …SR_6M, as the backend)
// The 2-year column stays readable (parseTreasuryCsv's default) for any later use.
// ─────────────────────────────────────────────────────────────────────────────

import type { Obs } from '@/lib/edge-signals';

export const ECB_2Y = 'YC/B.U2.EUR.4F.G_N_A.SV_C_YM.SR_2Y';
export const ECB_6M = 'YC/B.U2.EUR.4F.G_N_A.SV_C_YM.SR_6M';
const treasuryUrl = (year: number) =>
  `https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/${year}/all?type=daily_treasury_yield_curve&field_tdr_date_value=${year}`;
const ecbUrl = (start: string, key = ECB_2Y) => `https://data-api.ecb.europa.eu/service/data/${key}?startPeriod=${start}&format=csvdata&detail=dataonly`;

/** Split one CSV line, honouring double-quoted fields. */
function cells(line: string): string[] {
  const out: string[] = [];
  let cur = '', quoted = false;
  for (const ch of line) {
    if (ch === '"') quoted = !quoted;
    else if (ch === ',' && !quoted) { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out.map(c => c.trim());
}

/** Treasury yield-curve CSV (Date as MM/DD/YYYY, one column per tenor) → one tenor, oldest first. */
export function parseTreasuryCsv(csv: string, column = '2 Yr'): Obs[] {
  const lines = csv.trim().split(/\r?\n/);
  if (lines.length < 2) return [];
  const head = cells(lines[0]);
  const di = head.indexOf('Date'), vi = head.indexOf(column);
  if (di < 0 || vi < 0) return [];
  const out: Obs[] = [];
  for (const line of lines.slice(1)) {
    const f = cells(line);
    const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(f[di] ?? '');
    const v = parseFloat(f[vi]);
    if (m && Number.isFinite(v)) out.push({ date: `${m[3]}-${m[1]}-${m[2]}`, value: v });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/** ECB Data Portal csvdata → observations, oldest first (same rule as the backend parser). */
export function parseEcbCsv(csv: string): Obs[] {
  const lines = csv.trim().split(/\r?\n/);
  if (lines.length < 2) return [];
  const head = cells(lines[0]);
  const di = head.indexOf('TIME_PERIOD'), vi = head.indexOf('OBS_VALUE');
  if (di < 0 || vi < 0) return [];
  const out: Obs[] = [];
  for (const line of lines.slice(1)) {
    const f = cells(line);
    const v = parseFloat(f[vi]);
    if (f[di] && Number.isFinite(v)) out.push({ date: f[di], value: v });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

async function text(url: string): Promise<string | null> {
  try {
    const r = await fetch(url);
    return r.ok ? await r.text() : null;
  } catch {
    return null;
  }
}

const TENORS = {
  '3M': { treasury: '3 Mo', ecb: 'YC/B.U2.EUR.4F.G_N_A.SV_C_YM.SR_3M' }, '6M': { treasury: '6 Mo', ecb: ECB_6M },
  '1Y': { treasury: '1 Yr', ecb: 'YC/B.U2.EUR.4F.G_N_A.SV_C_YM.SR_1Y' }, '2Y': { treasury: '2 Yr', ecb: ECB_2Y },
} as const;

/** One tenor since `start` for both banks; a bank whose source fails comes back empty. */
export type RateTenor = keyof typeof TENORS;
export async function fetchRates(start: string, tenor: RateTenor): Promise<{ FED: Obs[]; ECB: Obs[] }> {
  const first = +start.slice(0, 4), last = new Date().getUTCFullYear();
  const years = Array.from({ length: last - first + 1 }, (_, i) => first + i);
  const [ecbCsv, ...treasury] = await Promise.all([text(ecbUrl(start, TENORS[tenor].ecb)), ...years.map(y => text(treasuryUrl(y)))]);
  const fed = treasury.flatMap(csv => (csv ? parseTreasuryCsv(csv, TENORS[tenor].treasury) : [])).filter(o => o.date >= start);
  const seen = new Set<string>();
  return {
    FED: fed.sort((a, b) => a.date.localeCompare(b.date)).filter(o => !seen.has(o.date) && !!seen.add(o.date)),
    ECB: ecbCsv ? parseEcbCsv(ecbCsv) : [],
  };
}

/** The ECB series behind the 3- and 6-month edge signals: AAA curve 3M/1Y/2Y and Euribor 6M/1Y (monthly averages). */
export const ECB_EDGE_KEYS = {
  '3M': 'YC/B.U2.EUR.4F.G_N_A.SV_C_YM.SR_3M',
  '1Y': 'YC/B.U2.EUR.4F.G_N_A.SV_C_YM.SR_1Y',
  '2Y': ECB_2Y,
  EUR6M: 'FM/M.U2.EUR.RT.MM.EURIBOR6MD_.HSTA',
  EUR1Y: 'FM/M.U2.EUR.RT.MM.EURIBOR1YD_.HSTA',
} as const;
export type EcbEdgeKey = keyof typeof ECB_EDGE_KEYS;

/** Monthly observations ("YYYY-MM") dated at the month's last day, when the average is complete (as the backend does). */
export const atMonthEnd = (obs: Obs[]): Obs[] => obs.map(o => {
  const m = o.date.match(/^(\d{4})-(\d{2})$/);
  return m ? { date: new Date(Date.UTC(+m[1], +m[2], 0)).toISOString().slice(0, 10), value: o.value } : o;
});

/** The ECB edge series since `start`, read directly from the ECB Data Portal; a series that fails comes back empty. */
export async function fetchEcbEdgeSeries(start: string): Promise<Record<EcbEdgeKey, Obs[]>> {
  const keys = Object.keys(ECB_EDGE_KEYS) as EcbEdgeKey[];
  const csvs = await Promise.all(keys.map(k => text(ecbUrl(start, ECB_EDGE_KEYS[k]))));
  return Object.fromEntries(keys.map((k, i) => [k, csvs[i] ? atMonthEnd(parseEcbCsv(csvs[i]!)) : []])) as Record<EcbEdgeKey, Obs[]>;
}

/** Fed tenors for the edge signals from the US Treasury's par yield curve, each yearly file read once (the backend uses FRED's bills and Treasuries). */
export async function fetchFedEdgeSeries(start: string): Promise<Record<'3M' | '1Y' | '2Y', Obs[]>> {
  const first = +start.slice(0, 4), last = new Date().getUTCFullYear();
  const csvs = await Promise.all(Array.from({ length: last - first + 1 }, (_, i) => text(treasuryUrl(first + i))));
  const read = (column: string) => {
    const seen = new Set<string>();
    return csvs.flatMap(csv => (csv ? parseTreasuryCsv(csv, column) : [])).filter(o => o.date >= start)
      .sort((a, b) => a.date.localeCompare(b.date)).filter(o => !seen.has(o.date) && !!seen.add(o.date));
  };
  return { '3M': read('3 Mo'), '1Y': read('1 Yr'), '2Y': read('2 Yr') };
}
