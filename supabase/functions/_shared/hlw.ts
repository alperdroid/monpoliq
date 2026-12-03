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
  const stream = new Blob([e.data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return await new Response(stream).text();
}

const unescapeXml = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

/** One sheet of an .xlsx workbook, by its name: rows of { column letter: text }. */
export async function xlsxSheet(file: Uint8Array, sheetName: string): Promise<Record<string, string>[]> {
  const z = zipEntries(file);
  const wb = await entryText(z.get('xl/workbook.xml'));
  const sheet = [...wb.matchAll(/<sheet\b[^>]*>/g)].map(m => m[0])
    .find(t => unescapeXml(t.match(/name="([^"]*)"/)?.[1] ?? '') === sheetName);
  if (!sheet) throw new Error(`sheet "${sheetName}" not found`);
  const rid = sheet.match(/r:id="([^"]*)"/)?.[1];
  const rels = await entryText(z.get('xl/_rels/workbook.xml.rels'));
  const rel = [...rels.matchAll(/<Relationship\b[^>]*>/g)].map(m => m[0]).find(t => t.includes(`Id="${rid}"`));
  let target = rel?.match(/Target="([^"]*)"/)?.[1];
  if (!target) throw new Error(`sheet "${sheetName}" has no file`);
  target = target.startsWith('/') ? target.slice(1) : `xl/${target}`;
  const shared = [...(await entryText(z.get('xl/sharedStrings.xml'))).matchAll(/<si>([\s\S]*?)<\/si>/g)]
    .map(m => unescapeXml([...m[1].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map(t => t[1]).join('')));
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

/** Both economies' estimates from the published file. */
export async function fetchHlw(): Promise<{ US: HlwPoint[]; EA: HlwPoint[] }> {
  const r = await fetch(HLW_URL);
  if (!r.ok) throw new Error(`HLW estimates: HTTP ${r.status}`);
  const rows = await xlsxSheet(new Uint8Array(await r.arrayBuffer()), HLW_SHEET);
  return { US: parseHlw(rows, 'US'), EA: parseHlw(rows, 'Euro Area') };
}
