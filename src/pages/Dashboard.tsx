import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine, Legend } from 'recharts';
import { Download } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useFittedModel } from '@/hooks/useFittedModel';
import { downloadCsv } from '@/lib/download-csv';
import { indexHistoryRows, monthlyAverages } from '@/lib/index-history';
import { getCachedSentimentItems } from '@/lib/api/sentiment';
import { fetchAIPredictions, toPredictionOutput, toCurrencyPrediction, toTreasuryPrediction } from '@/lib/api/predictions';
import { iso, type Item } from '@/lib/edge-signals';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { BankOutlook } from '@/components/dashboard/BankOutlook';
import { PredictionPanel } from '@/components/dashboard/PredictionPanel';
import { CIEWidget } from '@/components/dashboard/CIEWidget';
import { fetchTextSignals } from '@/components/edge/TextSignalsPanel';
import { StanceDecomposition } from '@/components/analytics/StanceDecomposition';
import { CrossBankSpread } from '@/components/analytics/CrossBankSpread';
import { SurpriseIndex } from '@/components/analytics/SurpriseIndex';
import { ChangePointSection } from '@/components/analytics/ChangePointTimeline';
import { ScoreAttribution } from '@/components/analytics/ScoreAttribution';
import { EvidenceLedger } from '@/components/analytics/EvidenceLedger';
import type { SentimentItem } from '@/lib/api/sentiment';

/** The Gemini-written outlook; fetched only when its tab is opened. */
function AiView({ allItems }: { allItems: SentimentItem[] }) {
  const { data: ai, isLoading } = useQuery({ queryKey: ['ai-predictions'], queryFn: fetchAIPredictions, staleTime: 1000 * 60 * 30, retry: 1 });
  const fed = ai ? toPredictionOutput(ai.fed, 'FED') : null;
  const ecb = ai ? toPredictionOutput(ai.ecb, 'ECB') : null;
  const eurusd = ai ? toCurrencyPrediction(ai.eurusd) : null;
  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">
        Written by Gemini from the scores and the calendar. A narrative, not a calibrated forecast: for calibrated odds see the
        fitted model above and its record on <Link to="/predictions" className="text-primary hover:underline">Predictions</Link>.
      </p>
      <CIEWidget allItems={allItems} aiPrediction={ai} isPredictionLoading={isLoading} />
      {isLoading ? <Skeleton className="h-48 w-full" /> : fed && ecb && eurusd ? (
        <PredictionPanel
          fedPrediction={fed} ecbPrediction={ecb} currencyPrediction={eurusd}
          treasuryPrediction={ai?.us10y ? toTreasuryPrediction(ai.us10y) : undefined}
          fedReasoning={ai?.fed.reasoning} ecbReasoning={ai?.ecb.reasoning}
          eurusdReasoning={ai?.eurusd.reasoning} us10yReasoning={ai?.us10y?.reasoning}
          generatedAt={ai?.generated_at} dataSummary={ai?.data_summary}
        />
      ) : (
        <p className="rounded-xl border border-border bg-card p-4 text-center text-xs text-muted-foreground">AI outlook unavailable right now.</p>
      )}
    </div>
  );
}

const Dashboard = () => {
  const { user } = useAuth();
  const today = iso(new Date());
  const [tab, setTab] = useState('moved');
  const { data: allItems = [], isLoading } = useQuery({ queryKey: ['all-sentiment-items'], queryFn: () => getCachedSentimentItems() });
  const { data: fitted, isLoading: fitting } = useFittedModel(allItems);
  const { data: textSignals } = useQuery({ queryKey: ['text-signals'], queryFn: fetchTextSignals, staleTime: 1000 * 60 * 30 });
  const lastFed = textSignals?.statements.filter(s => s.bank === 'FED').sort((a, b) => b.meeting.localeCompare(a.meeting))[0];
  const fedDissent = lastFed?.vote ? { meeting: lastFed.meeting, dissenters: lastFed.vote.dissenters, preferred: lastFed.vote.preferred } : null;
  const items = allItems as unknown as Item[];

  // Monthly average tone, last 18 months
  const cutoff = new Date();
  cutoff.setMonth(cutoff.getMonth() - 18);
  const cut = cutoff.toISOString().slice(0, 7);
  const recent = allItems.filter(i => i.item_date.slice(0, 7) >= cut);
  const fedMonthly = monthlyAverages(recent, 'FED');
  const ecbMonthly = monthlyAverages(recent, 'ECB');
  const months = [...new Set([...fedMonthly, ...ecbMonthly].map(m => m.month))].sort();
  const history = months.map(month => ({
    month,
    fed: fedMonthly.find(m => m.month === month)?.avg ?? null,
    ecb: ecbMonthly.find(m => m.month === month)?.avg ?? null,
  }));

  const downloadIndexHistory = () => {
    if (!user) return;
    downloadCsv(indexHistoryRows(allItems), ['month', 'fed_index', 'fed_items', 'ecb_index', 'ecb_items'],
      `monpol-index-history-${today}.csv`);
  };

  const ev = fitted?.ours.evaluation, mev = fitted?.market?.evaluation;

  return (
    <div className="space-y-6 animate-slide-in">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold">Policy outlook</h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            The published index blends what members say (45 days), the data (60 days) and recent rate actions. +1 is hawkish, −1 dovish.
          </p>
        </div>
        {ev && ev.n > 0 && (
          <p className="text-[11px] text-muted-foreground">
            Odds tested walk-forward on {ev.n} meetings since {ev.from?.slice(0, 4)}, Brier: our model <span className="font-mono text-foreground">{ev.brier?.toFixed(2)}</span>
            {mev && <>, market-implied <span className="font-mono text-foreground">{mev.brier?.toFixed(2)}</span></>}, "no change" <span className="font-mono">{ev.brierHold?.toFixed(2)}</span>
            {' '}· <Link to="/predictions" className="text-primary hover:underline">track record</Link>
          </p>
        )}
      </div>

      {isLoading ? (
        <div className="grid lg:grid-cols-2 gap-4"><Skeleton className="h-[420px]" /><Skeleton className="h-[420px]" /></div>
      ) : (
        <div className="grid lg:grid-cols-2 gap-4">
          {(['FED', 'ECB'] as const).map(b => (
            <BankOutlook key={b} bank={b} items={items} today={today} dissent={fedDissent}
              odds={fitted?.ours.next.find(n => n.bank === b)?.probs} marketOdds={fitted?.market?.next.find(n => n.bank === b)?.probs ?? null} oddsLoading={fitting} />
          ))}
        </div>
      )}

      {history.length > 0 && (
        <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
          <div className="flex items-center gap-2 mb-3">
            <h3 className="text-sm font-semibold">Tone by month</h3>
            <span className="text-[11px] text-muted-foreground">average score of all scored items, last 18 months</span>
            <div className="ml-auto">
              {user ? (
                <Button type="button" variant="outline" size="sm" onClick={downloadIndexHistory} className="h-7 text-[11px]">
                  <Download className="w-3 h-3 mr-1" /> CSV
                </Button>
              ) : (
                <Link to="/login" className="text-[11px] text-muted-foreground hover:text-primary">Sign in to download</Link>
              )}
            </div>
          </div>
          <ResponsiveContainer width="100%" height={220}>
            <AreaChart data={history} margin={{ left: -16, right: 8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
              <XAxis dataKey="month" tick={{ fontSize: 10 }} stroke="hsl(var(--muted-foreground))" />
              <YAxis tick={{ fontSize: 10 }} stroke="hsl(var(--muted-foreground))" />
              <Tooltip contentStyle={{ backgroundColor: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: 6, fontSize: 11 }}
                formatter={(v: number) => (typeof v === 'number' ? v.toFixed(3) : v)} />
              <Legend iconType="plainline" wrapperStyle={{ fontSize: 11 }} />
              <ReferenceLine y={0} stroke="hsl(var(--muted-foreground))" strokeDasharray="3 3" opacity={0.5} />
              <Area type="monotone" dataKey="fed" stroke="hsl(var(--primary))" fill="hsl(var(--primary) / 0.12)" strokeWidth={2} name="Fed" connectNulls />
              <Area type="monotone" dataKey="ecb" stroke="hsl(var(--prediction))" fill="hsl(var(--prediction) / 0.12)" strokeWidth={2} name="ECB" connectNulls />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}

      <Tabs value={tab} onValueChange={setTab} className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">Behind the numbers</h3>
          <TabsList className="h-8 max-w-full overflow-x-auto justify-start">
            <TabsTrigger value="moved" className="text-xs h-7">What moved it</TabsTrigger>
            <TabsTrigger value="evidence" className="text-xs h-7">Evidence</TabsTrigger>
            <TabsTrigger value="surprises" className="text-xs h-7">Surprises &amp; shifts</TabsTrigger>
            <TabsTrigger value="spread" className="text-xs h-7">Fed vs ECB</TabsTrigger>
            <TabsTrigger value="ai" className="text-xs h-7">AI view</TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="moved" className="space-y-4 mt-0">
          <ScoreAttribution allItems={allItems} />
          <div className="grid lg:grid-cols-2 gap-4">
            <div className="rounded-xl border border-border bg-card p-4 shadow-sm"><StanceDecomposition items={allItems as never} bank="FED" /></div>
            <div className="rounded-xl border border-border bg-card p-4 shadow-sm"><StanceDecomposition items={allItems as never} bank="ECB" /></div>
          </div>
        </TabsContent>
        <TabsContent value="evidence" className="mt-0"><EvidenceLedger allItems={allItems} /></TabsContent>
        <TabsContent value="surprises" className="space-y-4 mt-0">
          <SurpriseIndex allItems={allItems as never} />
          <ChangePointSection allItems={allItems as never} />
        </TabsContent>
        <TabsContent value="spread" className="mt-0"><CrossBankSpread allItems={allItems as never} /></TabsContent>
        <TabsContent value="ai" className="mt-0"><AiView allItems={allItems} /></TabsContent>
      </Tabs>
    </div>
  );
};

export default Dashboard;
