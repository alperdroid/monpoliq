import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { fetchCurve, compareWithModel, CURVE_SERIES, type MarketCurve } from "../_shared/market-data.ts";
import { MEETINGS_2026 } from "../_shared/scoring-weights.ts";

// Market curve vs the model, from published rates only (FRED, ECB Data Portal); no AI.

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const CACHE_HOURS = 3;

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const now = new Date();
    const today = now.toISOString().split("T")[0];
    const cacheKey = `curve-${today}-${Math.floor(now.getUTCHours() / CACHE_HOURS)}`;
    const force = (() => { try { return new URL(req.url).searchParams.get("force") === "1"; } catch { return false; } })();
    if (!force) {
      const { data: hit } = await sb.from("analysis_cache").select("result")
        .eq("analysis_type", "ois-overlay").eq("bank", "ALL").eq("data_hash", cacheKey).maybeSingle();
      if (hit?.result) return new Response(JSON.stringify(hit.result), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const start = new Date(now.getTime() - 30 * 86400000).toISOString().split("T")[0];
    const fredKey = Deno.env.get("FRED_API_KEY") || undefined;
    const [fed, ecb] = await Promise.all([fetchCurve("FED", start, fredKey), fetchCurve("ECB", start, fredKey)]);

    // The model's latest next-meeting probabilities (monetary-intelligence)
    const { data: pred } = await sb.from("prediction_cache").select("predictions, created_at")
      .order("created_at", { ascending: false }).limit(1).maybeSingle();
    const p = (pred?.predictions || {}) as any;
    const probs = (x: any) => x && Number.isFinite(x.hike_probability) ? { hike: x.hike_probability, cut: x.cut_probability } : null;
    const daysTo = (bank: string) => {
      const next = (MEETINGS_2026[bank] || []).find(d => d >= today);
      return next ? Math.round((new Date(next).getTime() - new Date(today).getTime()) / 86400000) : 999;
    };

    const fedRows = compareWithModel(fed, probs(p.fed), daysTo("FED"));
    const ecbRows = compareWithModel(ecb, probs(p.ecb), daysTo("ECB"));
    const lastDate = (c: MarketCurve) => c.points.map(x => x.date).filter(Boolean).sort().pop() ?? null;
    const note = (bank: string, rows: typeof fedRows) => {
      const y = rows.find(r => r.horizon === "1Y");
      if (y?.gap_bp == null) return `${bank}: no model comparison`;
      return `${bank}: 1Y market ${y.gap_bp > 0 ? "above" : "below"} the model's path by ${Math.abs(y.gap_bp)}bp`;
    };

    const result = {
      fed: fedRows,
      ecb: ecbRows,
      market_date: [lastDate(fed), lastDate(ecb)].filter(Boolean).sort().pop(),
      policy: { fed: fed.policy_rate, ecb: ecb.policy_rate },
      notes: `${note("Fed", fedRows)}; ${note("ECB", ecbRows)}. Bills and AAA yields include a small term premium over pure rate expectations.`,
      sources: {
        FED: CURVE_SERIES.FED.map(s => `${s.tenor}: ${s.label} (FRED ${s.id})`),
        ECB: CURVE_SERIES.ECB.map(s => `${s.tenor}: ${s.label} (ECB ${s.id})`),
      },
      model_basis: pred ? `model prediction of ${String(pred.created_at).slice(0, 10)}: 25bp × (P(hike) − P(cut)) at the next meeting, flat after` : "no model prediction stored",
      generated_at: now.toISOString(),
    };

    await sb.from("analysis_cache").upsert({ analysis_type: "ois-overlay", bank: "ALL", data_hash: cacheKey, result },
      { onConflict: "analysis_type,bank,data_hash" });

    return new Response(JSON.stringify(result), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (e) {
    console.error("ois-curve error:", e);
    return new Response(JSON.stringify({ error: (e as Error).message }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
});
