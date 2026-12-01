import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PredictionPanel } from '@/components/dashboard/PredictionPanel';
import { MarketSentimentTable } from '@/components/predictions/MarketSentimentTable';
import { TrackRecordPanel } from '@/components/predictions/TrackRecordPanel';
import { NextDecisionCompare } from '@/components/predictions/NextDecisionCompare';
import { useFittedModel } from '@/hooks/useFittedModel';
import { useEdgeHorizon } from '@/hooks/useEdgeHorizon';
import { EdgeHorizonPanel } from '@/components/edge/EdgeHorizonPanel';
import type { Item } from '@/lib/edge-signals';
import { getCachedSentimentItems } from '@/lib/api/sentiment';
import { fetchAIPredictions, toPredictionOutput, toCurrencyPrediction, toTreasuryPrediction } from '@/lib/api/predictions';

function AiOutlook() {
  const { data: ai, isLoading } = useQuery({ queryKey: ['ai-predictions'], queryFn: fetchAIPredictions, staleTime: 1000 * 60 * 30, retry: 1 });
  const fed = ai ? toPredictionOutput(ai.fed, 'FED') : null;
  const ecb = ai ? toPredictionOutput(ai.ecb, 'ECB') : null;
  const eurusd = ai ? toCurrencyPrediction(ai.eurusd) : null;
  if (isLoading) return <Skeleton className="h-64 w-full" />;
  if (!fed || !ecb || !eurusd) return <p className="rounded-xl border border-border bg-card p-4 text-center text-xs text-muted-foreground">AI outlook unavailable right now.</p>;
  return (
    <PredictionPanel
      fedPrediction={fed} ecbPrediction={ecb} currencyPrediction={eurusd}
      treasuryPrediction={ai?.us10y ? toTreasuryPrediction(ai.us10y) : undefined}
      fedReasoning={ai?.fed.reasoning} ecbReasoning={ai?.ecb.reasoning}
      eurusdReasoning={ai?.eurusd.reasoning} us10yReasoning={ai?.us10y?.reasoning}
      generatedAt={ai?.generated_at} dataSummary={ai?.data_summary}
    />
  );
}

const Predictions = () => {
  const [tab, setTab] = useState('outlook');
  const { data: allItems } = useQuery({ queryKey: ['all-sentiment-items'], queryFn: () => getCachedSentimentItems() });
  const { data: fitted, isLoading: fitting } = useFittedModel(allItems);
  const edge = useEdgeHorizon(allItems?.length ? (allItems as unknown as Item[]) : undefined);

  return (
    <div className="space-y-6 animate-slide-in">
      <div>
        <h1 className="text-xl font-semibold">Predictions</h1>
        <p className="text-xs text-muted-foreground mt-0.5">
          The next decision three ways, and how each has scored against the decisions that followed. For the next meeting the
          market&rsquo;s pricing has been the best guide; where our reading of the committee adds to it is over the next 3 and 6 months.
        </p>
      </div>

      <NextDecisionCompare fitted={fitted} fitting={fitting || !allItems} />

      <div className="space-y-2">
        <div>
          <h3 className="text-sm font-semibold">Where we claim an edge: the next 3 and 6 months</h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Market pricing plus the Board&rsquo;s tone, against market pricing alone. Better than the market since 2019 for the Fed, and
            for the ECB since rates left the floor in 2022; picked from many tries, so it is frozen and each month&rsquo;s call is recorded.
          </p>
        </div>
        <EdgeHorizonPanel data={edge.data} loading={edge.isLoading || !allItems} unavailable={edge.unavailable} recorded={edge.recorded}
          title="Edge over market pricing: next 3 and 6 months" />
      </div>

      <TrackRecordPanel />

      <Tabs value={tab} onValueChange={setTab} className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">More views</h3>
          <TabsList className="h-8 max-w-full overflow-x-auto justify-start">
            <TabsTrigger value="outlook" className="text-xs h-7">AI outlook</TabsTrigger>
            <TabsTrigger value="market" className="text-xs h-7">Market pricing</TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="outlook" className="mt-0"><AiOutlook /></TabsContent>
        <TabsContent value="market" className="mt-0"><MarketSentimentTable /></TabsContent>
      </Tabs>
    </div>
  );
};

export default Predictions;
