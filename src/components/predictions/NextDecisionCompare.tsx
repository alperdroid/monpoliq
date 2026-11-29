import { useQuery } from '@tanstack/react-query';
import { Skeleton } from '@/components/ui/skeleton';
import { OddsBar } from '@/components/dashboard/BankOutlook';
import { fetchAIPredictions, fetchMarketData } from '@/lib/api/predictions';
import type { NextCall } from '@/hooks/useFittedModel';
import type { Probs } from '@/lib/track-record';

type Bank = 'FED' | 'ECB';
const NAME: Record<Bank, string> = { FED: 'Federal Reserve', ECB: 'European Central Bank' };
const shortDate = (d: string) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

function View({ title, note, probs, loading, empty }: { title: string; note: string; probs: Probs | null; loading?: boolean; empty: string }) {
  return (
    <div className="space-y-1.5 py-3 border-t border-border first:border-t-0 first:pt-0">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-xs font-medium">{title}</p>
        <span className="text-[10px] text-muted-foreground text-right">{note}</span>
      </div>
      {loading ? <Skeleton className="h-8 w-full" /> : probs ? <OddsBar probs={probs} /> : <p className="text-xs text-muted-foreground">{empty}</p>}
    </div>
  );
}

/** The next decision three ways: fitted on the decisions since 2017 (no AI), the Gemini model, and published market pricing. */
export function NextDecisionCompare({ fitted, fitting }: { fitted: NextCall[] | undefined; fitting: boolean }) {
  const ai = useQuery({ queryKey: ['ai-predictions'], queryFn: fetchAIPredictions, staleTime: 1000 * 60 * 30, retry: 1 });
  const market = useQuery({ queryKey: ['market-sentiment'], queryFn: fetchMarketData, staleTime: 1000 * 60 * 30, retry: 1 });

  const aiProbs = (b: Bank): Probs | null => {
    const p = ai.data?.[b === 'FED' ? 'fed' : 'ecb'];
    return p ? { hike: p.hike_probability, hold: p.hold_probability, cut: p.cut_probability } : null;
  };
  const marketProbs = (b: Bank): Probs | null => {
    const i = market.data?.instruments.find(x => x.bank === b && x.category === 'rate_futures'
      && x.market_hike_prob != null && x.market_hold_prob != null && x.market_cut_prob != null);
    return i ? { hike: i.market_hike_prob!, hold: i.market_hold_prob!, cut: i.market_cut_prob! } : null;
  };

  return (
    <div className="grid lg:grid-cols-2 gap-4">
      {(['FED', 'ECB'] as const).map(b => {
        const f = fitted?.find(n => n.bank === b);
        return (
          <div key={b} className="rounded-xl border border-border bg-card p-4 shadow-sm">
            <div className="flex items-baseline justify-between mb-3">
              <div className="flex items-center gap-2">
                <span className={b === 'FED' ? 'w-2 h-2 rounded-full bg-primary' : 'w-2 h-2 rounded-full bg-prediction'} />
                <h2 className="text-sm font-semibold">{NAME[b]}</h2>
              </div>
              {f && <span className="text-xs text-muted-foreground">Next decision <span className="text-foreground font-medium">{shortDate(f.date)}</span></span>}
            </div>
            <View title="Fitted model" note="fitted on decisions since 2017, tested walk-forward · no AI" probs={f?.probs ?? null} loading={fitting}
              empty="Not enough decided meetings to fit." />
            <View title="AI model" note="Gemini reading the scores, calendar and short rates" probs={aiProbs(b)} loading={ai.isLoading}
              empty="Unavailable right now." />
            <View title="Market pricing" note="published futures / OIS odds, found by search" probs={marketProbs(b)} loading={market.isLoading}
              empty="No published pricing found; never estimated." />
          </div>
        );
      })}
    </div>
  );
}
