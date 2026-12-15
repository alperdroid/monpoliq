// ─────────────────────────────────────────────────────────────────────────────
// The FOMC's Summary of Economic Projections, read from the Fed's own table (fomcprojtablYYYYMMDD.htm, Table 1), no AI.
// Every table since 2017 has the same layout: a header row of years and "Longer run", then for each variable (real GDP,
// unemployment, PCE inflation, core PCE inflation, federal funds rate = the median of the dot plot) the medians and, on the
// next row, the previous SEP's medians ("September projection"). So one page gives both the new and the previous medians,
// and the change between them is read straight from the Fed's numbers (Dec 2026: before this, Gemini read the table and the
// previous SEP had to be stored; no SEP before Mar 2025 was stored).
// ─────────────────────────────────────────────────────────────────────────────

export type SepVariable = 'gdp' | 'unemployment' | 'pce' | 'core_pce' | 'fed_funds';
export interface SepTable {
  /** Column labels of the medians block: the years, then "Longer run". */
  columns: string[];
  current: Record<SepVariable, (number | null)[]>;
  previous: Record<SepVariable, (number | null)[]>;
  /** "September projection" etc.: which SEP the previous medians are from. */
  previousLabel: string | null;
}

export const sepTableUrl = (d8: string) => `https://www.federalreserve.gov/monetarypolicy/fomcprojtabl${d8}.htm`;
/** Every address the Fed has used for the table: fomcprojtabl…, and once fomcprojtable… (16 Mar 2022). */
export const sepTableUrls = (d8: string) => [sepTableUrl(d8), `https://www.federalreserve.gov/monetarypolicy/fomcprojtable${d8}.htm`];
/** SEP meeting dates (YYYYMMDD) linked from a calendar page (fomccalendars.htm links the tables from 2021). */
export const sepDatesFrom = (html: string) => [...new Set([...html.matchAll(/fomcprojtable?(\d{8})\.htm/g)].map(m => m[1]))].sort();
/** The stored row's title, as the live scrape writes it. */
export const sepTitle = (d8: string) => `FOMC Summary of Economic Projections — ${d8.slice(4, 6)}/${d8.slice(6, 8)}/${d8.slice(0, 4)}`;
/** YYYYMMDD of a stored SEP row's title ("… — 12/09/2026"). */
export function sepDate8(title: string): string | null {
  const m = title.match(/(\d{2})\/(\d{2})\/(\d{4})/);
  return m ? m[3] + m[1] + m[2] : null;
}
/** The SEP months: projections are published at the March, June, September and December meetings. */
export const isSepMonth = (d8: string) => ['03', '06', '09', '12'].includes(d8.slice(4, 6));

const ROW_OF: [RegExp, SepVariable][] = [
  [/^change in real gdp/i, 'gdp'], [/^unemployment rate/i, 'unemployment'], [/^pce inflation/i, 'pce'],
  [/^core pce inflation/i, 'core_pce'], [/^federal funds rate/i, 'fed_funds'],
];
const decode = (s: string) => s.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#8211;|&ndash;/g, '–')
  .replace(/&#\d+;/g, ' ').replace(/\s+/g, ' ').trim();
const num = (s: string | undefined) => (s != null && /^-?\d+(\.\d+)?$/.test(s.trim()) ? Number(s.trim()) : null);

/** Table 1 of an SEP page; null when the page has no such table. */
export function parseSepTable(html: string): SepTable | null {
  const table = html.match(/<table[\s\S]*?<\/table>/i)?.[0];
  if (!table) return null;
  const rows = [...table.matchAll(/<tr[\s\S]*?<\/tr>/gi)].map(r => [...r[0].matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi)].map(c => decode(c[1])));
  // the medians block: the first run of year / "Longer run" labels, up to where the years start again
  let columns: string[] = [];
  for (const cells of rows) {
    const labels = cells.filter(c => /^\d{4}$/.test(c) || /^longer run$/i.test(c));
    if (labels.length < 2) continue;
    for (const l of labels) { if (columns.includes(l)) break; columns.push(l); }
    break;
  }
  if (!columns.length) return null;
  const empty = () => ({ gdp: [], unemployment: [], pce: [], core_pce: [], fed_funds: [] }) as Record<SepVariable, (number | null)[]>;
  const current = empty(), previous = empty();
  let previousLabel: string | null = null, last: SepVariable | null = null;
  for (const cells of rows) {
    const name = cells[0] ?? '';
    const v = ROW_OF.find(([re]) => re.test(name))?.[1];
    const values = cells.slice(1, 1 + columns.length).map(num);
    if (v) { current[v] = values; last = v; continue; }
    if (last && /projection$/i.test(name)) { previous[last] = values; previousLabel ??= name; last = null; }
  }
  if (!current.fed_funds.length) return null;
  return { columns, current, previous, previousLabel };
}

export interface SepDelta { name: string; delta: number; direction: 'hh' | 'lh'; weight: number }

export interface SepScoreOptions {
  /** Scales the federal funds rate (the dot plot) against the economic projections. */
  dotWeight?: number;
  /** Count the dot for the year after next too (the plot's third column). */
  yearAfter?: boolean;
  /** Count the economic projections (GDP, unemployment, inflation); false = the dot plot alone. */
  economy?: boolean;
}

/** Changes from the previous SEP: this year, next year (and the year after), the longer run. */
export function sepDeltas(t: SepTable, opts: SepScoreOptions = {}): SepDelta[] {
  const { dotWeight = 1, yearAfter = false, economy = true } = opts;
  const out: SepDelta[] = [];
  const pick = (v: SepVariable, i: number) => {
    const a = t.current[v]?.[i], b = t.previous[v]?.[i];
    return a != null && b != null ? a - b : null;
  };
  const lr = t.columns.findIndex(c => /^longer run$/i.test(c));
  const base: [SepVariable, string, 'hh' | 'lh', number[]][] = [
    ['gdp', 'GDP', 'hh', [2, 1.5]], ['unemployment', 'UE', 'lh', [2, 1.5]], ['pce', 'PCE', 'hh', [3, 2]],
    ['core_pce', 'Core PCE', 'hh', [3.5, 2.5]], ['fed_funds', 'FFR', 'hh', yearAfter ? [3, 2.5, 2.5] : [3, 2.5]],
  ];
  const yearLabel = ['current yr', 'next yr', 'year after'];
  for (const [v, label, dir, weights] of base) {
    if (!economy && v !== 'fed_funds') continue;
    weights.forEach((w, i) => {
      const d = pick(v, i);
      if (d != null) out.push({ name: `${label} ${yearLabel[i]}`, delta: d, direction: dir, weight: v === 'fed_funds' ? w * dotWeight : w });
    });
  }
  if (lr >= 0) {
    const d = pick('fed_funds', lr);
    if (d != null) out.push({ name: 'FFR longer-run', delta: d, direction: 'hh', weight: 2 * dotWeight });
  }
  return out;
}

/** Score of the changes: each delta over 0.3pp, clamped to ±1, weighted; hawkish when projections and dots move up. */
export function scoreSepDeltas(deltas: SepDelta[]): { score: number; label: string; reasons: string[] } {
  if (!deltas.length) return { score: 0, label: 'neutral', reasons: ['No comparable projections found'] };
  let sum = 0, weight = 0;
  const reasons: string[] = [];
  for (const d of deltas) {
    let s = Math.max(-1, Math.min(1, d.delta / 0.3));
    if (d.direction === 'lh') s = -s;
    sum += s * d.weight;
    weight += d.weight;
    if (Math.abs(d.delta) >= 0.05) {
      const dir = d.direction === 'hh' ? (d.delta > 0 ? '↑hawk' : '↓dove') : (d.delta > 0 ? '↓dove' : '↑hawk');
      reasons.push(`${d.name}: ${d.delta > 0 ? '+' : ''}${d.delta.toFixed(1)}pp ${dir}`);
    }
  }
  const score = Math.max(-1, Math.min(1, Math.round((sum / weight) * 1000) / 1000));
  return { score, label: score > 0.05 ? 'hawkish' : score < -0.05 ? 'dovish' : 'neutral', reasons: reasons.length ? reasons : ['Minimal changes from previous SEP'] };
}

/**
 * How the SEP is scored (owner, Dec 2026, "moderate"): the dot plot counts twice against the economic projections and
 * the dot for the year after next is added. Walk-forward over all 38 SEPs 2017–2026 our model went 0.3226 → 0.3232
 * (t 1.19, within noise); the owner wanted more weight on the dots and projections. Changing this changes every SEP score:
 * bump SEP_SCORE_VERSION so the scrape re-scores the stored rows (runSepScoring).
 */
export const SEP_SCORE_OPTIONS: SepScoreOptions = { dotWeight: 2, yearAfter: true };
export const SEP_SCORE_VERSION = 'sep-table-v1:dots2+year-after';

/** The published score of one SEP. */
export const scoreSepTable = (t: SepTable) => scoreSepDeltas(sepDeltas(t, SEP_SCORE_OPTIONS));
