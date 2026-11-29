import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Skeleton } from '@/components/ui/skeleton';
import { getCachedSentimentItems } from '@/lib/api/sentiment';
import { indexSeries, addDays, iso, type Item, type Obs } from '@/lib/edge-signals';
import { ToneYieldPanel } from '@/components/edge/ToneYieldPanel';
import { SwingVoterPanel } from '@/components/edge/SwingVoterPanel';
import { LastWordPanel } from '@/components/edge/LastWordPanel';
import { ElasticityPanel } from '@/components/edge/ElasticityPanel';
import { LeadLagPanel } from '@/components/edge/LeadLagPanel';
import { DataSurprisePanel } from '@/components/edge/DataSurprisePanel';
import { TextSignalsPanel, fetchTextSignals } from '@/components/edge/TextSignalsPanel';
import { fetchTwoYearYields } from '@/lib/market-history-client';

interface MarketHistory {
  fed: Record<string, Obs[]>; ecb: Record<string, Obs[]>; generated_at: string; error?: string; direct?: boolean;
  /** 2-year yields since 2019 (older deployments omit it). */
  long2y?: { FED: Obs[]; ECB: Obs[] };
}

/** The market-history function; if it cannot be reached, the same 2-year yields read straight from Treasury and the ECB. */
const LONG_START = '2019-01-01';

async function fetchMarketHistory(): Promise<MarketHistory | null> {
  const { data, error } = await supabase.functions.invoke('market-history', { body: {} });
  if (!error && !data?.error) {
    const mh = data as MarketHistory;
    // an older deployment sends ~2 years only: add the long 2-year series from the same published sources
    if (!mh.long2y?.FED?.length || !mh.long2y?.ECB?.length) {
      const y = await fetchTwoYearYields(LONG_START);
      if (y.FED.length || y.ECB.length) return { ...mh, long2y: y, direct: true };
    }
    return mh;
  }
  const y = await fetchTwoYearYields(LONG_START);
  if (!y.FED.length && !y.ECB.length) return null;
  return { fed: { '2Y': y.FED }, ecb: { '2Y': y.ECB }, long2y: y, generated_at: new Date().toISOString(), direct: true };
}

const EdgeSignals = () => {
  const today = iso(new Date());
  const { data: allItems = [], isLoading } = useQuery({ queryKey: ['all-sentiment-items'], queryFn: () => getCachedSentimentItems() });
  const { data: market, isLoading: marketLoading } = useQuery({ queryKey: ['market-history'], queryFn: fetchMarketHistory, staleTime: 1000 * 60 * 60 });
  const items = allItems as unknown as Item[];
  const { data: textSignals } = useQuery({ queryKey: ['text-signals'], queryFn: fetchTextSignals, staleTime: 1000 * 60 * 30 });
  const lastFed = textSignals?.statements.filter(s => s.bank === 'FED').sort((a, b) => b.meeting.localeCompare(a.meeting))[0];
  const fedDissent = lastFed?.vote ? { meeting: lastFed.meeting, dissenters: lastFed.vote.dissenters, preferred: lastFed.vote.preferred } : null;

  // The index as it stood each week (last 2 years), for the Fed→ECB lead-lag
  const weekly = useMemo(() => ({
    FED: indexSeries(items, 'FED', addDays(today, -728), today, 7),
    ECB: indexSeries(items, 'ECB', addDays(today, -728), today, 7),
  }), [items, today]);
  // the long 2-year series where the backend has it, else the ~2 years in the curve history
  const yields = market ? {
    FED: market.long2y?.FED?.length ? market.long2y.FED : market.fed['2Y'] ?? [],
    ECB: market.long2y?.ECB?.length ? market.long2y.ECB : market.ecb['2Y'] ?? [],
  } : null;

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
          <ToneYieldPanel items={items} yields={yields} asOf={today} loading={marketLoading}
            source={market ? (market.direct ? 'US Treasury daily yield curve (Fed) and ECB Data Portal AAA curve (ECB), read directly' : 'FRED DGS2 (Fed) and ECB Data Portal AAA curve (ECB)') : undefined} />
          <div className="grid lg:grid-cols-2 gap-4">
            <SwingVoterPanel items={items} asOf={today} fedDissent={fedDissent} />
            <LastWordPanel items={items} asOf={today} />
          </div>
          <TextSignalsPanel />
          <div className="grid lg:grid-cols-2 gap-4">
            <ElasticityPanel items={items} asOf={today} />
            <LeadLagPanel fed={weekly.FED} ecb={weekly.ECB} />
          </div>
          <DataSurprisePanel items={items} asOf={today} />
        </>
      )}
    </div>
  );
};

export default EdgeSignals;
