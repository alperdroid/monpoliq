// Empirical Policy Corner: each bank's reaction function, re-estimated from published data on every refresh
// (_shared/reaction-function.ts: inertial rule on inflation and slack, off the lower bound, judged walk-forward).
// No AI, no pasted coefficients. Rates and curves come through _shared/market-data.ts; euro-area HICP after the
// ECB's series ends (Bulgaria's entry, 2026) from Eurostat. ECB slack: the New York Fed's output gap (HLW; the
// unemployment gap if that file cannot be read, and the card says so). Cached 12 hours in analysis_cache.

import { euroHicp, fetchSeries, type SeriesSpec } from '../_shared/market-data.ts';
import { reactionFunction, type ReactionResult } from '../_shared/reaction-function.ts';
import { fetchHlw } from '../_shared/hlw.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const CACHE_TYPE = 'policy_reaction_v18';
const CACHE_TTL_HOURS = 12;
const START = '1998-01-01';
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || '';
const SUPABASE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';

const fred = (id: string): SeriesSpec => ({ tenor: 'Spot', id, source: 'FRED', label: id });
const ecb = (id: string): SeriesSpec => ({ tenor: 'Spot', id, source: 'ECB', label: id });


async function compute() {
  const fredKey = Deno.env.get('FRED_API_KEY') || undefined;
  const [hlw, dff, pce, unrate, nrou, dgs2, dfr, hicp, eaUnemp, aaa2y] = await Promise.all([
    fetchHlw().catch(e => { console.log('HLW estimates unavailable:', e instanceof Error ? e.message : e); return null; }),
    fetchSeries(fred('DFF'), START, fredKey), fetchSeries(fred('PCEPILFE'), START, fredKey),
    fetchSeries(fred('UNRATE'), START, fredKey), fetchSeries(fred('NROU'), START, fredKey),
    fetchSeries(fred('DGS2'), START, fredKey),
    fetchSeries(ecb('FM/D.U2.EUR.4F.KR.DFR.LEV'), START), euroHicp(),
    fetchSeries(ecb('LFSI/M.I9.S.UNEHRT.TOTAL0.15_74.T'), '1998-01'),
    fetchSeries(ecb('YC/B.U2.EUR.4F.G_N_A.SV_C_YM.SR_2Y'), START),
  ]);
  const run = (f: () => ReactionResult) => { try { return { result: f(), error: null }; } catch (e) { return { result: null, error: e instanceof Error ? e.message : String(e) }; } };
  const fed = run(() => reactionFunction('FED', { rate: dff, inflation: pce, unemployment: unrate, nairu: nrou, market: dgs2 }));
  const ecbR = run(() => reactionFunction('ECB', { rate: dfr, inflation: hicp, unemployment: eaUnemp, market: aaa2y, outputGap: hlw?.EA }));
  return {
    fed: fed.result, ecb: ecbR.result, errors: { fed: fed.error, ecb: ecbR.error },
    method: 'inertial-rule-v1', generated_at: new Date().toISOString(),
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
    if (result.fed || result.ecb) await setCache(result);
    return new Response(JSON.stringify(result), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  } catch (e) {
    console.error('policy-reaction error:', e);
    return new Response(JSON.stringify({ error: String(e) }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }
});
