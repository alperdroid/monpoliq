// ─────────────────────────────────────────────────────────────────────────────
// Published market rates for the browser (the fitted decision model's 6-month rates): the market-history edge function (FRED, ECB Data Portal),
// with series an older deployment lacks, or all of them when it cannot be reached, read straight
// from the US Treasury and the ECB (src/lib/market-history-client.ts). Nothing estimated, no AI.
// ─────────────────────────────────────────────────────────────────────────────

import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { fetchRates, fetchEcbEdgeSeries, fetchFedEdgeSeries, type EcbEdgeKey } from '@/lib/market-history-client';
import type { Obs } from '@/lib/edge-signals';

type ByBank = { FED: Obs[]; ECB: Obs[] };

export interface MarketHistory {
  fed: Record<string, Obs[]>;
  ecb: Record<string, Obs[]>;
  generated_at: string;
  error?: string;
  /** 6-month rates since late 2016 (the fitted decision model). */
  short6m?: ByBank;
  /** Both curves since late 2016 (the 3- and 6-month edge signals' benchmark): Fed 3M/1Y/2Y (6M in short6m); ECB AAA 3M/1Y/2Y and Euribor 6M/1Y. */
  edge?: { FED?: Record<'3M' | '1Y' | '2Y', Obs[]>; ECB?: Record<EcbEdgeKey, Obs[]> };
  /** Which series came straight from Treasury / the ECB instead of the backend. */
  direct?: { short6m?: boolean; edge?: boolean };
}

export const SHORT_START = '2016-09-01';

/** Both banks' series present and reaching back to `start` (an older deployment sends a shorter one). */
const has = (s: ByBank | undefined, start: string) => {
  const by = new Date(new Date(start + 'T00:00:00Z').getTime() + 14 * 86400000).toISOString().slice(0, 10);
  return !!s?.FED?.length && !!s?.ECB?.length && s.FED[0].date <= by && s.ECB[0].date <= by;
};
/** Per bank, the series reaching further back: the backend's, or the one read directly. */
function merge(backend: ByBank | undefined, direct: ByBank | null): { series: ByBank; usedDirect: boolean } {
  const out: ByBank = { FED: backend?.FED ?? [], ECB: backend?.ECB ?? [] };
  let usedDirect = false;
  for (const b of ['FED', 'ECB'] as const) {
    const d = direct?.[b] ?? [];
    if (d.length && (!out[b].length || d[0].date < out[b][0].date)) { out[b] = d; usedDirect = true; }
  }
  return { series: out, usedDirect };
}

export async function fetchMarketHistory(): Promise<MarketHistory | null> {
  const { data, error } = await supabase.functions.invoke('market-history', { body: {} });
  const mh: MarketHistory | null = !error && !data?.error ? (data as MarketHistory) : null;
  const by = new Date(new Date(SHORT_START + 'T00:00:00Z').getTime() + 45 * 86400000).toISOString().slice(0, 10);
  const reaches = (r?: Record<string, Obs[]>) => !!r && Object.values(r).length > 0 && Object.values(r).every(s => s?.length > 0 && s[0].date <= by);
  const fedOk = reaches(mh?.edge?.FED), ecbOk = reaches(mh?.edge?.ECB);
  const [short6mDirect, fedDirect, ecbDirect] = await Promise.all([
    has(mh?.short6m, SHORT_START) ? null : fetchRates(SHORT_START, '6M'),
    fedOk ? null : fetchFedEdgeSeries(SHORT_START),
    ecbOk ? null : fetchEcbEdgeSeries(SHORT_START),
  ]);
  const short6m = merge(mh?.short6m, short6mDirect);
  if (!mh && !short6m.series.FED.length && !short6m.series.ECB.length) return null;
  return {
    ...(mh ?? { fed: {}, ecb: {}, generated_at: new Date().toISOString() }),
    short6m: short6m.series,
    edge: { FED: fedOk ? mh!.edge!.FED : fedDirect ?? undefined, ECB: ecbOk ? mh!.edge!.ECB : ecbDirect ?? undefined },
    direct: { short6m: short6m.usedDirect, edge: !fedOk || !ecbOk },
  };
}

/** Cached for an hour and shared by every page that reads market rates. */
export function useMarketHistory() {
  return useQuery({ queryKey: ['market-history'], queryFn: fetchMarketHistory, staleTime: 1000 * 60 * 60, retry: 1 });
}
