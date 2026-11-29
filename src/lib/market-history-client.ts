// ─────────────────────────────────────────────────────────────────────────────
// Browser fallback for the 2-year yields behind the tone–pricing gap, used only when the
// market-history edge function cannot be reached. Same published data, read directly from
// sources that allow browser requests (no AI, nothing estimated):
//   Fed: US Treasury daily par yield curve, 2-year (the series FRED publishes as DGS2)
//   ECB: ECB Data Portal, AAA euro-area government spot curve, 2-year (YC …SR_2Y, as the backend)
// ─────────────────────────────────────────────────────────────────────────────

import type { Obs } from '@/lib/edge-signals';

export const ECB_2Y = 'YC/B.U2.EUR.4F.G_N_A.SV_C_YM.SR_2Y';
const treasuryUrl = (year: number) =>
  `https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/${year}/all?type=daily_treasury_yield_curve&field_tdr_date_value=${year}`;
const ecbUrl = (start: string) => `https://data-api.ecb.europa.eu/service/data/${ECB_2Y}?startPeriod=${start}&format=csvdata&detail=dataonly`;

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

/** 2-year yields since `start` for both banks; a bank whose source fails comes back empty. */
export async function fetchTwoYearYields(start: string): Promise<{ FED: Obs[]; ECB: Obs[] }> {
  const first = +start.slice(0, 4), last = new Date().getUTCFullYear();
  const years = Array.from({ length: last - first + 1 }, (_, i) => first + i);
  const [ecbCsv, ...treasury] = await Promise.all([text(ecbUrl(start)), ...years.map(y => text(treasuryUrl(y)))]);
  const fed = treasury.flatMap(csv => (csv ? parseTreasuryCsv(csv) : [])).filter(o => o.date >= start);
  const seen = new Set<string>();
  return {
    FED: fed.sort((a, b) => a.date.localeCompare(b.date)).filter(o => !seen.has(o.date) && !!seen.add(o.date)),
    ECB: ecbCsv ? parseEcbCsv(ecbCsv) : [],
  };
}
