import { useQuery } from '@tanstack/react-query';
import { Skeleton } from '@/components/ui/skeleton';
import { OddsBar } from '@/components/dashboard/BankOutlook';
import { fetchAIPredictions } from '@/lib/api/predictions';
import type { FittedOutlook } from '@/hooks/useFittedModel';
import { argmax, type Probs } from '@/lib/track-record';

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

const pct = (x: number) => `${Math.round(x * 100)}%`;

/** The next decision three ways: our model (the published index), what the market prices, and the Gemini model. */
export function NextDecisionCompare({ fitted, fitting }: { fitted: FittedOutlook | undefined; fitting: boolean }) {
  const ai = useQuery({ queryKey: ['ai-predictions'], queryFn: fetchAIPredictions, staleTime: 1000 * 60 * 30, retry: 1 });

  const aiProbs = (b: Bank): Probs | null => {
    const p = ai.data?.[b === 'FED' ? 'fed' : 'ecb'];
    return p ? { hike: p.hike_probability, hold: p.hold_probability, cut: p.cut_probability } : null;
  };
  const d = fitted?.disagreement;

  return (
    <div className="grid lg:grid-cols-2 gap-4">
      {(['FED', 'ECB'] as const).map(b => {
        const f = fitted?.ours.next.find(n => n.bank === b);
        const m = fitted?.market?.next.find(n => n.bank === b);
        const split = f && m && argmax(f.probs) !== argmax(m.probs);
        return (
          <div key={b} className="rounded-xl border border-border bg-card p-4 shadow-sm">
            <div className="flex items-baseline justify-between mb-3">
              <div className="flex items-center gap-2">
                <span className={b === 'FED' ? 'w-2 h-2 rounded-full bg-primary' : 'w-2 h-2 rounded-full bg-prediction'} />
                <h2 className="text-sm font-semibold">{NAME[b]}</h2>
              </div>
              {f && <span className="text-xs text-muted-foreground">Next decision <span className="text-foreground font-medium">{shortDate(f.date)}</span></span>}
            </div>
            <View title="Our model" note="the published index + last move, fitted on decisions since 2017 · no AI" probs={f?.probs ?? null} loading={fitting}
              empty="Not enough decided meetings to fit." />
            <View title="Market-implied" note="6-month rate − policy rate, turned into odds on past meetings" probs={m?.probs ?? null} loading={fitting}
              empty="Market rates could not be loaded." />
            {split && f && m && (
              <p className="text-[11px] rounded-md bg-prediction/10 px-2.5 py-1.5 my-1">
                <span className="font-medium">Our model and the market disagree:</span> ours says {argmax(f.probs)} ({pct(f.probs[argmax(f.probs)])}),
                the market {argmax(m.probs)} ({pct(m.probs[argmax(m.probs)])}).
                {d && d.n > 0 && ` When they disagreed before, ours was right ${d.oursRight} and the market ${d.marketRight} of ${d.n} times.`}
              </p>
            )}
            <View title="AI model" note="Gemini reading the scores, calendar and short rates" probs={aiProbs(b)} loading={ai.isLoading}
              empty="Unavailable right now." />
          </div>
        );
      })}
    </div>
  );
}
