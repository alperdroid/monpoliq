import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { fetchCurve, fetchSeries, CURVE_SERIES, EURIBOR_SERIES, atMonthEnd } from "../_shared/market-data.ts";

// Daily published rates (FRED, ECB Data Portal): the short curve over ~2 years, the 6-month rate since 2016
// (the fitted decision model) and both banks' curves (ECB with Euribor) since 2016 (the 3- and 6-month edge
// signals' market benchmark). Read-only; cached a few hours in analysis_cache.

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const CACHE_HOURS = 3;
const DAYS = 800;   // about two years, so signals can be checked over several meeting cycles
// The 6-month rate from late 2016: the fitted decision model reads it before every meeting since 2017.
const SHORT_START = "2016-09-01";
const TENOR = (bank: "FED" | "ECB", tenor: "3M" | "6M" | "1Y" | "2Y") => CURVE_SERIES[bank].find(s => s.tenor === tenor)!;

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  try {
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const now = new Date();
    const cacheKey = `${now.toISOString().slice(0, 10)}-${Math.floor(now.getUTCHours() / CACHE_HOURS)}`;
    const { data: hit } = await sb.from("analysis_cache").select("result")
      .eq("analysis_type", "market-history").eq("bank", "ALL").eq("data_hash", cacheKey).maybeSingle();
    if (hit?.result) return new Response(JSON.stringify(hit.result), { headers: { ...corsHeaders, "Content-Type": "application/json" } });

    const start = new Date(now.getTime() - DAYS * 86400000).toISOString().slice(0, 10);
    const fredKey = Deno.env.get("FRED_API_KEY") || undefined;
    const [fed, ecb, fed6m, ecb6m, ecb3m, ecb1y, ecb2y, eur6m, eur1y, fed3m, fed1y, fed2y] = await Promise.all([
      fetchCurve("FED", start, fredKey), fetchCurve("ECB", start, fredKey),
      fetchSeries(TENOR("FED", "6M"), SHORT_START, fredKey), fetchSeries(TENOR("ECB", "6M"), SHORT_START, fredKey),
      fetchSeries(TENOR("ECB", "3M"), SHORT_START), fetchSeries(TENOR("ECB", "1Y"), SHORT_START), fetchSeries(TENOR("ECB", "2Y"), SHORT_START),
      fetchSeries(EURIBOR_SERIES[0], SHORT_START), fetchSeries(EURIBOR_SERIES[1], SHORT_START),
      fetchSeries(TENOR("FED", "3M"), SHORT_START, fredKey), fetchSeries(TENOR("FED", "1Y"), SHORT_START, fredKey), fetchSeries(TENOR("FED", "2Y"), SHORT_START, fredKey),
    ]);
    const result = {
      fed: fed.history,
      ecb: ecb.history,
      short6m: { FED: fed6m, ECB: ecb6m, from: SHORT_START, sources: { FED: TENOR("FED", "6M").label, ECB: TENOR("ECB", "6M").label } },
      edge: { FED: { "3M": fed3m, "1Y": fed1y, "2Y": fed2y }, ECB: { "3M": ecb3m, "1Y": ecb1y, "2Y": ecb2y, EUR6M: atMonthEnd(eur6m), EUR1Y: atMonthEnd(eur1y) }, from: SHORT_START },
      sources: { FED: CURVE_SERIES.FED.map(s => `${s.tenor}: ${s.label}`), ECB: CURVE_SERIES.ECB.map(s => `${s.tenor}: ${s.label}`) },
      generated_at: now.toISOString(),
    };
    await sb.from("analysis_cache").upsert({ analysis_type: "market-history", bank: "ALL", data_hash: cacheKey, result },
      { onConflict: "analysis_type,bank,data_hash" });
    return new Response(JSON.stringify(result), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (e) {
    console.error("market-history error:", e);
    return new Response(JSON.stringify({ error: (e as Error).message }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
});
