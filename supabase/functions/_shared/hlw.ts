// ─────────────────────────────────────────────────────────────────────────────
// Holston–Laubach–Williams estimates of the natural rate of interest (r*) and the output gap, published by the
// New York Fed for the US and the euro area (quarterly, one-sided). The Taylor rule corner takes its neutral rate
// and output gap from here instead of fixed assumptions. The file is an .xlsx (a zip of XML sheets); this reads
// the "HLW Estimates" sheet by its headers, so a moved column is found again.
// ─────────────────────────────────────────────────────────────────────────────

export const HLW_URL = 'https://www.newyorkfed.org/medialibrary/media/research/economists/williams/data/Holston_Laubach_Williams_current_estimates.xlsx';
export const HLW_SHEET = 'HLW Estimates';

/** Every file of a zip archive, by name (central directory): bytes and method (0 stored, 8 deflate). */
export function zipEntries(zip: Uint8Array): Map<string, { data: Uint8Array; method: number }> {
  const dv = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  let eocd = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('not a zip archive');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const out = new Map<string, { data: Uint8Array; method: number }>();
  const dec = new TextDecoder();
  for (let k = 0; k < count; k++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('zip central directory not found');
    const method = dv.getUint16(p + 10, true), size = dv.getUint32(p + 20, true);
    const nameLen = dv.getUint16(p + 28, true), extra = dv.getUint16(p + 30, true), comment = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const name = dec.decode(zip.subarray(p + 46, p + 46 + nameLen));
    if (dv.getUint32(local, true) !== 0x04034b50) throw new Error('zip local header not found');
    const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
    out.set(name, { data: zip.subarray(start, start + size), method });
    p += 46 + nameLen + extra + comment;
  }
  return out;
}

async function entryText(e: { data: Uint8Array; method: number } | undefined): Promise<string> {
  if (!e) return '';
  if (e.method === 0) return new TextDecoder().decode(e.data);
  if (e.method !== 8) throw new Error(`zip method ${e.method} not supported`);
  const stream = new Blob([new Uint8Array(e.data)]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return await new Response(stream).text();
}

const unescapeXml = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

/** An .xlsx workbook: its sheet names, and each sheet's rows of { column letter: text } (shared strings read once). */
export async function xlsxWorkbook(file: Uint8Array): Promise<{ names: string[]; sheet: (name: string) => Promise<Record<string, string>[]> }> {
  const z = zipEntries(file);
  const wb = await entryText(z.get('xl/workbook.xml'));
  const rels = await entryText(z.get('xl/_rels/workbook.xml.rels'));
  const sheets = [...wb.matchAll(/<sheet\b[^>]*>/g)].map(m => m[0]).map(t => ({
    name: unescapeXml(t.match(/name="([^"]*)"/)?.[1] ?? ''), rid: t.match(/r:id="([^"]*)"/)?.[1] ?? '',
  }));
  const shared = [...(await entryText(z.get('xl/sharedStrings.xml'))).matchAll(/<si>([\s\S]*?)<\/si>/g)]
    .map(m => unescapeXml([...m[1].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map(t => t[1]).join('')));
  const sheet = async (name: string) => {
    const sh = sheets.find(x => x.name === name);
    if (!sh) throw new Error(`sheet "${name}" not found`);
    const rel = [...rels.matchAll(/<Relationship\b[^>]*>/g)].map(m => m[0]).find(t => t.includes(`Id="${sh.rid}"`));
    let target = rel?.match(/Target="([^"]*)"/)?.[1];
    if (!target) throw new Error(`sheet "${name}" has no file`);
    target = target.startsWith('/') ? target.slice(1) : `xl/${target}`;
    const xml = await entryText(z.get(target));
    const rows: Record<string, string>[] = [];
    for (const r of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
      const row: Record<string, string> = {};
      for (const c of r[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const col = c[1].match(/r="([A-Z]+)\d+"/)?.[1];
        if (!col) continue;
        const type = c[1].match(/t="([^"]*)"/)?.[1];
        const inner = c[2] ?? '';
        let v = inner.match(/<v>([\s\S]*?)<\/v>/)?.[1] ?? '';
        if (type === 's' && v) v = shared[+v] ?? '';
        else if (type === 'inlineStr') v = [...inner.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map(t => t[1]).join('');
        row[col] = unescapeXml(v).trim();
      }
      rows.push(row);
    }
    return rows;
  };
  return { names: sheets.map(x => x.name), sheet };
}

/** One sheet of an .xlsx workbook, by its name: rows of { column letter: text }. */
export async function xlsxSheet(file: Uint8Array, sheetName: string): Promise<Record<string, string>[]> {
  return (await xlsxWorkbook(file)).sheet(sheetName);
}

export interface HlwPoint {
  /** First month of the quarter, YYYY-MM. */
  start: string;
  /** Natural real rate of interest, %. */
  rstar: number;
  /** Output gap, % of potential output. */
  gap: number;
}

const quarterStart = (m: string) => { const [y, mo] = m.split('-').map(Number); return `${y}-${String(3 * Math.floor((mo - 1) / 3) + 1).padStart(2, '0')}`; };

/** The estimate known in a month (YYYY-MM): the latest quarter that ended before the month's quarter began. */
export function hlwKnownIn(hlw: HlwPoint[], month: string): HlwPoint | null {
  const qs = quarterStart(month.slice(0, 7));
  let hit: HlwPoint | null = null;
  for (const p of hlw) if (p.start < qs) hit = p;
  return hit;
}

/** Excel's day number (1900 system) → YYYY-MM. */
const excelMonth = (serial: number) => new Date(Date.UTC(1899, 11, 30) + serial * 86400000).toISOString().slice(0, 7);

/**
 * The estimates of one economy ('US', 'Euro Area', 'Canada'): the header row names the groups ("Natural Rate
 * (r*)", "Output Gap"), the row under it the economies; dates are in the first column.
 */
export function parseHlw(rows: Record<string, string>[], economy: string): HlwPoint[] {
  const colIndex = (c: string) => [...c].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
  const groupsAt = rows.findIndex(r => Object.values(r).some(v => /^natural rate/i.test(v)) && Object.values(r).some(v => /^output gap/i.test(v)));
  if (groupsAt < 0 || !rows[groupsAt + 1]) throw new Error('HLW: header rows not found');
  const groups = Object.entries(rows[groupsAt]).filter(([, v]) => v).map(([c, v]) => ({ at: colIndex(c), name: v }));
  const columnOf = (group: RegExp) => {
    const g = groups.find(x => group.test(x.name));
    if (!g) throw new Error(`HLW: no ${group} column`);
    const next = Math.min(...groups.filter(x => x.at > g.at).map(x => x.at), Infinity);
    const hit = Object.entries(rows[groupsAt + 1]).find(([c, v]) => v.toLowerCase() === economy.toLowerCase() && colIndex(c) >= g.at && colIndex(c) < next);
    if (!hit) throw new Error(`HLW: no ${economy} under ${group}`);
    return hit[0];
  };
  const rc = columnOf(/^natural rate/i), gc = columnOf(/^output gap/i);
  const dateCol = Object.entries(rows[groupsAt + 1]).find(([, v]) => /^date$/i.test(v))?.[0] ?? 'A';
  const out: HlwPoint[] = [];
  for (const r of rows.slice(groupsAt + 2)) {
    const d = Number(r[dateCol]), rs = Number(r[rc]), g = Number(r[gc]);
    if (r[dateCol] && Number.isFinite(d) && d > 0 && r[rc] && r[gc] && Number.isFinite(rs) && Number.isFinite(g)) out.push({ start: excelMonth(d), rstar: rs, gap: g });
  }
  return out.sort((a, b) => a.start.localeCompare(b.start));
}

export const HLW_REALTIME_URL = 'https://www.newyorkfed.org/medialibrary/media/research/economists/williams/data/Holston_Laubach_Williams_real_time_estimates.xlsx';

/** One real-time vintage: the estimates as published with data up to `quarter` (one sheet per vintage, "2015Q4"…). */
export interface HlwVintage { quarter: string; US: HlwPoint[]; EA: HlwPoint[] }

/** Every vintage in the real-time file (sheets named by their last quarter); a sheet that cannot be read is skipped. */
export async function parseHlwVintages(file: Uint8Array): Promise<HlwVintage[]> {
  const wb = await xlsxWorkbook(file);
  const out: HlwVintage[] = [];
  for (const name of wb.names.filter(n => /^\d{4}Q[1-4]$/.test(n))) {
    try {
      const rows = await wb.sheet(name);
      out.push({ quarter: name, US: parseHlw(rows, 'US'), EA: parseHlw(rows, 'Euro Area') });
    } catch (e) { console.log(`HLW vintage ${name} skipped:`, e instanceof Error ? e.message : e); }
  }
  return out.sort((a, b) => qIndex(a.quarter) - qIndex(b.quarter));
}

const qIndex = (q: string) => { const [y, n] = q.split('Q').map(Number); return y * 4 + n - 1; };
const monthQIndex = (m: string) => { const [y, mo] = m.split('-').map(Number); return y * 4 + Math.floor((mo - 1) / 3); };

/**
 * The vintage known in a month: published about two quarters after its last data point (2026Q2 from October 2026),
 * and at most four quarters old (the estimates were suspended from mid-2020 to 2023; a stale vintage is not used).
 */
export function vintageKnownIn(vintages: HlwVintage[], month: string): HlwVintage | null {
  let hit: HlwVintage | null = null;
  for (const v of vintages) if (qIndex(v.quarter) + 2 <= monthQIndex(month)) hit = v;
  return hit && monthQIndex(month) - qIndex(hit.quarter) <= 4 ? hit : null;
}

export const LW_URL = 'https://www.newyorkfed.org/medialibrary/media/research/economists/williams/data/Laubach_Williams_current_estimates.xlsx';

/**
 * Laubach–Williams (US only; the model HLW extends), "data" sheet: under "One-Sided Estimates" the columns rstar, g, z,
 * Output gap; the two-sided estimates follow and are not used (they look ahead).
 */
export function parseLw(rows: Record<string, string>[]): HlwPoint[] {
  const head = rows.findIndex(r => Object.values(r).some(v => /^date$/i.test(v)) && Object.values(r).some(v => /^rstar$/i.test(v)));
  if (head < 0) throw new Error('LW: header row not found');
  const colIndex = (c: string) => [...c].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
  const cols = Object.entries(rows[head]).sort((x, y) => colIndex(x[0]) - colIndex(y[0]));
  const dateCol = cols.find(([, v]) => /^date$/i.test(v))![0];
  const rc = cols.find(([, v]) => /^rstar$/i.test(v))![0];
  const gc = cols.find(([c, v]) => /^output gap$/i.test(v) && colIndex(c) > colIndex(rc))?.[0];
  if (!gc) throw new Error('LW: no output gap column');
  const out: HlwPoint[] = [];
  for (const r of rows.slice(head + 1)) {
    const d = Number(r[dateCol]), rs = Number(r[rc]), g = Number(r[gc]);
    if (r[dateCol] && Number.isFinite(d) && d > 0 && r[rc] && Number.isFinite(rs) && Number.isFinite(g)) out.push({ start: excelMonth(d), rstar: rs, gap: g });
  }
  return out.sort((x, y) => x.start.localeCompare(y.start));
}

export async function fetchLw(): Promise<HlwPoint[]> {
  const r = await fetch(LW_URL);
  if (!r.ok) throw new Error(`LW estimates: HTTP ${r.status}`);
  return parseLw(await (await xlsxWorkbook(new Uint8Array(await r.arrayBuffer()))).sheet('data'));
}

/** Both economies' estimates from the published file. */
export async function fetchHlw(): Promise<{ US: HlwPoint[]; EA: HlwPoint[] }> {
  const r = await fetch(HLW_URL);
  if (!r.ok) throw new Error(`HLW estimates: HTTP ${r.status}`);
  const rows = await xlsxSheet(new Uint8Array(await r.arrayBuffer()), HLW_SHEET);
  return { US: parseHlw(rows, 'US'), EA: parseHlw(rows, 'Euro Area') };
}
