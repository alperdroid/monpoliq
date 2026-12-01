// Builds supabase/functions/_shared/fraser_index.json: the FRASER speeches of Reserve Bank presidents that count
// (in office, in a year their bank votes; 2017 on), with their dates and text URLs. Read by sentiment-analysis
// mode 'backfill-fraser-history'. Rerun to pick up items FRASER has added since:
//   deno run --allow-net --allow-read --allow-write scripts/build-fraser-index.ts
import {
  FRASER, FRASER_COLLECTIONS, FRASER_FIRST_YEAR, countsOn, parseBrowseData, itemFromMetadata, type FraserItem,
} from '../supabase/functions/_shared/fraser-history.ts';
import { fomcVoterBanks } from '../supabase/functions/_shared/fed-speeches.ts';

const OUT = new URL('../supabase/functions/_shared/fraser_index.json', import.meta.url);
const thisYear = new Date().getUTCFullYear();

async function get(url: string, tries = 4): Promise<string> {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url);
      if (r.ok) return await r.text();
    } catch { /* retried */ }
    await new Promise(res => setTimeout(res, 1500 * (i + 1)));
  }
  throw new Error('could not read ' + url);
}

async function pool<T, R>(xs: T[], n: number, f: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(xs.length);
  let next = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    while (next < xs.length) { const i = next++; out[i] = await f(xs[i]); }
  }));
  return out;
}

const index: FraserItem[] = [];
for (const c of FRASER_COLLECTIONS) {
  // the decades holding a year in which this president's speeches count
  const years = Array.from({ length: thisYear - FRASER_FIRST_YEAR + 1 }, (_, i) => FRASER_FIRST_YEAR + i)
    .filter(y => fomcVoterBanks(y).includes(c.bank) && `${y}-12-31` >= c.since && (!c.until || `${y}-01-01` < c.until));
  const decades = new Set(years.map(y => String(Math.floor(y / 10) * 10)));
  const listed = parseBrowseData(await get(FRASER + c.title)).filter(it => decades.has(it.decade.replace(/s$/, '')));
  const metas = await pool(listed, 6, async it => {
    try { return JSON.parse(await get(`${FRASER}/metadata.php?type=item&id=${it.id}&json=1`)); } catch { return null; }
  });
  const kept = metas.map(m => (m ? itemFromMetadata(m, c) : null))
    .filter((x): x is FraserItem => !!x && x.date >= `${FRASER_FIRST_YEAR}-01-01` && countsOn(c, x.date));
  console.log(`${c.president.padEnd(22)} ${c.bank.padEnd(14)} voting years ${years.join(',') || '—'} · listed ${listed.length} · kept ${kept.length}`);
  index.push(...kept);
}
index.sort((a, b) => a.date.localeCompare(b.date) || a.president.localeCompare(b.president));
await Deno.writeTextFile(OUT, JSON.stringify({ built: new Date().toISOString().slice(0, 10), items: index }, null, 1) + '\n');
console.log(`${index.length} speeches written to ${OUT.pathname}`);
