// ─────────────────────────────────────────────────────────────────────────────
// Published market rates for the browser: the market-history edge function (FRED, ECB Data Portal),
// with series an older deployment lacks, or all of them when it cannot be reached, read straight
// from the US Treasury and the ECB (src/lib/market-history-client.ts). Nothing estimated, no AI.
// ─────────────────────────────────────────────────────────────────────────────

import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { fetchRates } from '@/lib/market-history-client';
import type { Obs } from '@/lib/edge-signals';

type ByBank = { FED: Obs[]; ECB: Obs[] };

export interface MarketHistory {
  fed: Record<string, Obs[]>;
  ecb: Record<string, Obs[]>;
  generated_at: string;
  error?: string;
  /** 2-year yields since 2019 (Edge Signals: who moves first). */
  long2y?: ByBank;
  /** 6-month rates since late 2016 (the fitted decision model). */
  short6m?: ByBank;
  /** Which series came straight from Treasury / the ECB instead of the backend. */
  direct?: { long2y?: boolean; short6m?: boolean };
}

export const LONG_START = '2019-01-01';
export const SHORT_START = '2016-09-01';

const has = (s?: ByBank) => !!s?.FED?.length && !!s?.ECB?.length;
const any = (s: ByBank) => s.FED.length > 0 || s.ECB.length > 0;

export async function fetchMarketHistory(): Promise<MarketHistory | null> {
  const { data, error } = await supabase.functions.invoke('market-history', { body: {} });
  let mh: MarketHistory | null = !error && !data?.error ? (data as MarketHistory) : null;
  const direct: MarketHistory['direct'] = {};
  const [long2y, short6m] = await Promise.all([
    has(mh?.long2y) ? null : fetchRates(LONG_START, '2Y'),
    has(mh?.short6m) ? null : fetchRates(SHORT_START, '6M'),
  ]);
  if (!mh) {
    if (!(long2y && any(long2y)) && !(short6m && any(short6m))) return null;
    mh = { fed: { '2Y': long2y?.FED ?? [] }, ecb: { '2Y': long2y?.ECB ?? [] }, generated_at: new Date().toISOString() };
  }
  if (long2y && any(long2y)) { mh = { ...mh, long2y }; direct.long2y = true; }
  if (short6m && any(short6m)) { mh = { ...mh, short6m }; direct.short6m = true; }
  return { ...mh, direct };
}

/** Cached for an hour and shared by every page that reads market rates. */
export function useMarketHistory() {
  return useQuery({ queryKey: ['market-history'], queryFn: fetchMarketHistory, staleTime: 1000 * 60 * 60, retry: 1 });
}
