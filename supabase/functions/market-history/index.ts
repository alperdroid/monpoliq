import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { fetchCurve, fetchSeries, CURVE_SERIES } from "../_shared/market-data.ts";

// Daily published yields (FRED, ECB Data Portal) for change-based signals such as the
// tone–pricing gap. Read-only; cached a few hours in analysis_cache.

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const CACHE_HOURS = 3;
const DAYS = 800;   // about two years, so signals can be checked over several meeting cycles
// The 2-year yield alone goes back further: the tone–yield lead–lag needs several years of weeks.
const LONG_START = "2019-01-01";
// The 6-month rate from late 2016: the fitted decision model reads it before every meeting since 2017.
const SHORT_START = "2016-09-01";
const TENOR = (bank: "FED" | "ECB", tenor: "2Y" | "6M") => CURVE_SERIES[bank].find(s => s.tenor === tenor)!;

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
    const [fed, ecb, fedLong, ecbLong, fed6m, ecb6m] = await Promise.all([
      fetchCurve("FED", start, fredKey), fetchCurve("ECB", start, fredKey),
      fetchSeries(TENOR("FED", "2Y"), LONG_START, fredKey), fetchSeries(TENOR("ECB", "2Y"), LONG_START, fredKey),
      fetchSeries(TENOR("FED", "6M"), SHORT_START, fredKey), fetchSeries(TENOR("ECB", "6M"), SHORT_START, fredKey),
    ]);
    const result = {
      fed: fed.history,
      ecb: ecb.history,
      long2y: { FED: fedLong, ECB: ecbLong, from: LONG_START },
      short6m: { FED: fed6m, ECB: ecb6m, from: SHORT_START, sources: { FED: TENOR("FED", "6M").label, ECB: TENOR("ECB", "6M").label } },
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
