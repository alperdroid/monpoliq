import { useQuery } from '@tanstack/react-query';
import { bankEdge, type BankEdge, type EdgeRates } from '@/lib/edge-horizon';
import { useMarketHistory, type MarketHistory } from '@/lib/api/market-history';
import type { Item } from '@/lib/edge-signals';

/** The series the edge signals read, from the market history (backend or the direct fallback); null when any is missing. */
export function edgeRates(mh: MarketHistory | null | undefined): EdgeRates | null {
  const f = mh?.edge?.FED, e = mh?.edge?.ECB, s = mh?.short6m;
  if (!f || !e || !s?.FED?.length || !s?.ECB?.length) return null;
  if (![f['3M'], f['1Y'], f['2Y'], e['3M'], e['1Y'], e['2Y'], e.EUR6M, e.EUR1Y].every(x => x?.length)) return null;
  return {
    fed: { '3M': f['3M'], '6M': s.FED, '1Y': f['1Y'], '2Y': f['2Y'] },
    ecb: { '3M': e['3M'], '6M': s.ECB, '1Y': e['1Y'], '2Y': e['2Y'], EUR6M: e.EUR6M, EUR1Y: e.EUR1Y },
  };
}

/** Both banks' 3- and 6-month edge signals, computed once per data load. */
export function useEdgeHorizon(items: Item[] | undefined) {
  const market = useMarketHistory();
  const rates = edgeRates(market.data);
  const today = new Date().toISOString().slice(0, 10);
  const q = useQuery({
    queryKey: ['edge-horizon', items?.length ?? 0, items?.[0]?.item_date ?? '', rates ? rates.fed['6M'].length + rates.fed['3M'].length + rates.ecb.EUR6M.length : 0, today],
    enabled: !!items?.length && !!rates,
    queryFn: (): Record<'FED' | 'ECB', BankEdge> => ({ FED: bankEdge(items!, 'FED', rates!, today), ECB: bankEdge(items!, 'ECB', rates!, today) }),
    staleTime: Infinity,
  });
  return { ...q, isLoading: q.isLoading || market.isLoading || (!!items?.length && !!rates && q.isPending), unavailable: !market.isLoading && !rates };
}
