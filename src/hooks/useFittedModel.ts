import { useQuery } from '@tanstack/react-query';
import { fittedOutlook } from '@/lib/empirical-model';
import { useMarketHistory } from '@/lib/api/market-history';
import type { SentimentItem } from '@/lib/api/sentiment';

export type { NextCall, FittedOutlook } from '@/lib/empirical-model';

/** Cached across pages: the fit runs once per data load, after the market rates have arrived (or failed). */
export function useFittedModel(allItems: SentimentItem[] | undefined) {
  const market = useMarketHistory();
  const rates = market.data?.short6m ?? null;
  const q = useQuery({
    queryKey: ['fitted-outlook', allItems?.length ?? 0, allItems?.[0]?.item_date ?? '', rates ? `${rates.FED.length}:${rates.ECB.length}` : 'none'],
    enabled: !!allItems?.length && !market.isLoading,
    queryFn: () => fittedOutlook(allItems!, rates),
    staleTime: Infinity,
  });
  // still loading while the rates are on their way, not "nothing to fit"
  return { ...q, isLoading: q.isLoading || market.isLoading || (!!allItems?.length && q.isPending) };
}
