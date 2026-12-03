// Taylor rule corner: what the standard published rules prescribe for each bank (_shared/taylor-rules.ts), from
// published inputs: inflation (FRED core PCE; ECB HICP continued from Eurostat), r* and the output gap
// (Holston–Laubach–Williams, New York Fed, with its real-time vintages; for the Fed also Laubach–Williams and the FOMC's
// longer-run rate, as a range), the overnight rate and the 2-year rate (_shared/market-data.ts).
// No AI, no fixed r* or natural rate. Cached 12 hours in analysis_cache.

import { euroHicp, fetchSeries, type SeriesSpec } from '../_shared/market-data.ts';
import { fetchHlw, fetchLw, HLW_REALTIME_URL, parseHlwVintages, type HlwVintage } from '../_shared/hlw.ts';
import { taylorRules, TARGET, type RstarSource, type TaylorResult } from '../_shared/taylor-rules.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const CACHE_TYPE = 'taylor_rules_v4';
const CACHE_TTL_HOURS = 12;
const START = '1998-01-01';
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || '';
const SUPABASE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';

const fred = (id: string): SeriesSpec => ({ tenor: 'Spot', id, source: 'FRED', label: id });
const ecb = (id: string): SeriesSpec => ({ tenor: 'Spot', id, source: 'ECB', label: id });


/** The NY Fed's real-time vintages (1.8MB, one sheet per quarter since 2015Q4); without them the real-time view is left out. */
async function fetchVintages(): Promise<HlwVintage[]> {
  try {
    const r = await fetch(HLW_REALTIME_URL);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await parseHlwVintages(new Uint8Array(await r.arrayBuffer()));
  } catch (e) {
    console.log('HLW real-time vintages unavailable:', e instanceof Error ? e.message : e);
    return [];
  }
}

async function compute() {
  const fredKey = Deno.env.get('FRED_API_KEY') || undefined;
  const [hlw, vintages, lw, sepLongRun, dff, pce, dgs2, eonia, estr, hicp, aaa2y] = await Promise.all([
    fetchHlw().catch(e => e instanceof Error ? e : new Error(String(e))),
    fetchVintages(),
    fetchLw().catch(e => { console.log('LW estimates unavailable:', e instanceof Error ? e.message : e); return []; }),
    fetchSeries(fred('FEDTARMDLR'), '2012-01-01', fredKey),
    fetchSeries(fred('DFF'), START, fredKey), fetchSeries(fred('PCEPILFE'), START, fredKey), fetchSeries(fred('DGS2'), START, fredKey),
    fetchSeries(ecb('FM/M.U2.EUR.4F.MM.EONIA.HSTA'), '1999-01'), fetchSeries(ecb('EST/B.EU000A2X2A25.WT'), '2019-10'),
    euroHicp(), fetchSeries(ecb('YC/B.U2.EUR.4F.G_N_A.SV_C_YM.SR_2Y'), START),
  ]);
  const run = (f: () => TaylorResult) => { try { return { result: f(), error: null }; } catch (e) { return { result: null, error: e instanceof Error ? e.message : String(e) }; } };
  if (hlw instanceof Error) return { fed: null, ecb: null, errors: { fed: hlw.message, ecb: hlw.message }, method: 'textbook-rules-v1', generated_at: new Date().toISOString() };
  // the overnight rate: EONIA until €STR began (October 2019)
  const ecbRate = [...eonia.filter(o => o.date < '2019-10'), ...estr];
  // other published r* for the US: Laubach–Williams, and the FOMC's longer-run funds rate (SEP median) minus the 2% target.
  // The ECB publishes no regular r* series, so the euro area has HLW alone.
  const fedRstar: RstarSource[] = [
    ...(lw.length ? [{ label: 'Laubach–Williams', source: 'New York Fed', quarterly: lw }] : []),
    ...(sepLongRun.length ? [{ label: 'FOMC longer-run rate minus 2%', source: 'Summary of Economic Projections, median', dated: sepLongRun.map(o => ({ date: o.date, value: o.value - TARGET })) }] : []),
  ];
  const fed = run(() => taylorRules('FED', { rate: dff, inflation: pce, hlw: hlw.US, market: dgs2, vintages, rstarSources: fedRstar }));
  const ecbR = run(() => taylorRules('ECB', { rate: ecbRate, inflation: hicp, hlw: hlw.EA, market: aaa2y, vintages }));
  return {
    fed: fed.result, ecb: ecbR.result, errors: { fed: fed.error, ecb: ecbR.error },
    method: 'textbook-rules-v1', generated_at: new Date().toISOString(),
  };
}

async function getCached() {
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/analysis_cache?select=result,created_at&analysis_type=eq.${CACHE_TYPE}&order=created_at.desc&limit=1`,
      { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` } });
    if (!r.ok) return null;
    const rows = await r.json();
    if (!rows?.length || (Date.now() - new Date(rows[0].created_at).getTime()) / 3600000 > CACHE_TTL_HOURS) return null;
    return rows[0].result;
  } catch { return null; }
}

async function setCache(result: unknown) {
  try {
    await fetch(`${SUPABASE_URL}/rest/v1/analysis_cache?on_conflict=analysis_type,bank,data_hash`, {
      method: 'POST',
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({ analysis_type: CACHE_TYPE, bank: 'ALL', data_hash: new Date().toISOString().slice(0, 13), result }),
    });
  } catch (e) { console.warn('cache write failed:', e); }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  try {
    const cached = await getCached();
    if (cached) return new Response(JSON.stringify(cached), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    const result = await compute();
    if (result.fed && result.ecb) await setCache(result);
    return new Response(JSON.stringify(result), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  } catch (e) {
    console.error('taylor-rule error:', e);
    return new Response(JSON.stringify({ error: String(e) }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }
});
