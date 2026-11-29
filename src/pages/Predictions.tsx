import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PredictionPanel } from '@/components/dashboard/PredictionPanel';
import { PivotProbabilityPanel } from '@/components/predictions/PivotProbabilityPanel';
import { MultiHorizonPanel } from '@/components/predictions/MultiHorizonPanel';
import { MarketSentimentTable } from '@/components/predictions/MarketSentimentTable';
import { TrackRecordPanel } from '@/components/predictions/TrackRecordPanel';
import { NextDecisionCompare } from '@/components/predictions/NextDecisionCompare';
import { useFittedModel } from '@/hooks/useFittedModel';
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

  return (
    <div className="space-y-6 animate-slide-in">
      <div>
        <h1 className="text-xl font-semibold">Predictions</h1>
        <p className="text-xs text-muted-foreground mt-0.5">
          The next decision three ways, and how each has scored against the decisions that followed.
        </p>
      </div>

      <NextDecisionCompare fitted={fitted?.next} fitting={fitting || !allItems} />

      <TrackRecordPanel />

      <Tabs value={tab} onValueChange={setTab} className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">More views</h3>
          <TabsList className="h-8 max-w-full overflow-x-auto justify-start">
            <TabsTrigger value="outlook" className="text-xs h-7">AI outlook</TabsTrigger>
            <TabsTrigger value="market" className="text-xs h-7">Market pricing</TabsTrigger>
            <TabsTrigger value="horizons" className="text-xs h-7">Horizons</TabsTrigger>
            <TabsTrigger value="pivot" className="text-xs h-7">Pivot risk</TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="outlook" className="mt-0"><AiOutlook /></TabsContent>
        <TabsContent value="market" className="mt-0"><MarketSentimentTable /></TabsContent>
        <TabsContent value="horizons" className="mt-0"><MultiHorizonPanel /></TabsContent>
        <TabsContent value="pivot" className="mt-0"><PivotProbabilityPanel /></TabsContent>
      </Tabs>
    </div>
  );
};

export default Predictions;
