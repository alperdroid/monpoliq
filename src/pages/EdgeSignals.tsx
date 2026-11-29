import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Skeleton } from '@/components/ui/skeleton';
import { getCachedSentimentItems } from '@/lib/api/sentiment';
import { indexSeries, addDays, iso, type Item, type Obs } from '@/lib/edge-signals';
import { TonePricingGapPanel } from '@/components/edge/TonePricingGapPanel';
import { SwingVoterPanel } from '@/components/edge/SwingVoterPanel';
import { LastWordPanel } from '@/components/edge/LastWordPanel';
import { ElasticityPanel } from '@/components/edge/ElasticityPanel';
import { LeadLagPanel } from '@/components/edge/LeadLagPanel';
import { TextSignalsPanel, fetchTextSignals } from '@/components/edge/TextSignalsPanel';

interface MarketHistory { fed: Record<string, Obs[]>; ecb: Record<string, Obs[]>; generated_at: string; error?: string }

async function fetchMarketHistory(): Promise<MarketHistory | null> {
  const { data, error } = await supabase.functions.invoke('market-history', { body: {} });
  if (error || data?.error) return null;
  return data as MarketHistory;
}

const EdgeSignals = () => {
  const today = iso(new Date());
  const { data: allItems = [], isLoading } = useQuery({ queryKey: ['all-sentiment-items'], queryFn: () => getCachedSentimentItems() });
  const { data: market } = useQuery({ queryKey: ['market-history'], queryFn: fetchMarketHistory, staleTime: 1000 * 60 * 60 });
  const items = allItems as unknown as Item[];
  const { data: textSignals } = useQuery({ queryKey: ['text-signals'], queryFn: fetchTextSignals, staleTime: 1000 * 60 * 30 });
  const lastFed = textSignals?.statements.filter(s => s.bank === 'FED').sort((a, b) => b.meeting.localeCompare(a.meeting))[0];
  const fedDissent = lastFed?.vote ? { meeting: lastFed.meeting, dissenters: lastFed.vote.dissenters, preferred: lastFed.vote.preferred } : null;

  // The index as it stood each day (last ~13 months) and each week (last 2 years)
  const daily = useMemo(() => ({
    FED: indexSeries(items, 'FED', addDays(today, -400), today, 1),
    ECB: indexSeries(items, 'ECB', addDays(today, -400), today, 1),
  }), [items, today]);
  const weekly = useMemo(() => ({
    FED: indexSeries(items, 'FED', addDays(today, -728), today, 7),
    ECB: indexSeries(items, 'ECB', addDays(today, -728), today, 7),
  }), [items, today]);
  const yields = market ? { FED: market.fed['2Y'] ?? [], ECB: market.ecb['2Y'] ?? [] } : null;

  return (
    <div className="space-y-4 animate-slide-in">
      <div>
        <h1 className="text-lg font-semibold">Edge Signals</h1>
        <p className="text-xs text-muted-foreground">
          Signals about surprise and the vote rather than the level of tone, built on the frozen scores, the verified
          committee roster, the meeting calendar and published market rates. Each panel shows its own track record where one exists.
        </p>
      </div>

      {isLoading ? <Skeleton className="h-64 w-full" /> : (
        <>
          <TonePricingGapPanel index={daily} yields={yields} />
          <div className="grid lg:grid-cols-2 gap-4">
            <SwingVoterPanel items={items} asOf={today} fedDissent={fedDissent} />
            <LastWordPanel items={items} asOf={today} />
          </div>
          <TextSignalsPanel />
          <div className="grid lg:grid-cols-2 gap-4">
            <ElasticityPanel items={items} asOf={today} />
            <LeadLagPanel fed={weekly.FED} ecb={weekly.ECB} />
          </div>
        </>
      )}
    </div>
  );
};

export default EdgeSignals;
