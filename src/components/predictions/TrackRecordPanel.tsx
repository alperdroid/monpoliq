import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { cn } from '@/lib/utils';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Target } from 'lucide-react';
import { argmax } from '@/lib/track-record';
import { useFittedModel, type FittedOutlook } from '@/hooks/useFittedModel';
import { useShowMore } from '@/components/analytics/ShowMore';
import { getCachedSentimentItems } from '@/lib/api/sentiment';

const pct = (x: number) => `${Math.round(x * 100)}%`;
const fmt = (x: number | null, d = 3) => (x == null ? '—' : x.toFixed(d));

type Ev = FittedOutlook['ours']['evaluation'];
const ACTION_CLS: Record<string, string> = { hike: 'text-signal-hawkish', cut: 'text-signal-dovish', hold: '' };

function ModelScore({ title, note, ev, bank }: { title: string; note: string; ev: Ev; bank: 'FED' | 'ECB' | 'ALL' }) {
  const rows = ev.rows.filter(r => bank === 'ALL' || r.bank === bank);
  const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const moves = rows.filter(r => r.outcome !== 'hold');
  return (
    <div className="space-y-1">
      <p className="text-xs font-medium">{title} <span className="text-[10px] font-normal text-muted-foreground">{note}</span></p>
      <div className="grid grid-cols-4 gap-2 text-xs">
        <div><p className="text-[10px] text-muted-foreground">Brier</p><p className="font-mono font-semibold">{fmt(mean(rows.map(r => r.brier)))}</p></div>
        <div><p className="text-[10px] text-muted-foreground">"No change"</p><p className="font-mono">{fmt(mean(rows.map(r => (r.outcome === 'hold' ? 0 : 2))))}</p></div>
        <div><p className="text-[10px] text-muted-foreground">Hit rate</p><p className="font-mono">{rows.length ? pct(mean(rows.map(r => (r.hit ? 1 : 0)))!) : '—'}</p></div>
        <div><p className="text-[10px] text-muted-foreground">Moves called</p><p className="font-mono">{moves.filter(r => r.hit).length} of {moves.length}</p></div>
      </div>
    </div>
  );
}

/** Our model and the market-implied one, each judged walk-forward, and the meetings where they disagreed. */
function FittedRecord({ fitted, bank, loading }: { fitted: FittedOutlook | undefined; bank: 'FED' | 'ECB' | 'ALL'; loading: boolean }) {
  const rows = useMemo(() => {
    if (!fitted) return [];
    const mk = fitted.market?.evaluation.rows ?? [];
    return fitted.ours.evaluation.rows.filter(r => bank === 'ALL' || r.bank === bank).slice().reverse()
      .map(o => ({ o, m: mk.find(x => x.bank === o.bank && x.date === o.date) ?? null }));
  }, [fitted, bank]);
  const { visible, footer } = useShowMore(rows, 12, bank);
  if (loading) return <Skeleton className="h-40 w-full" />;
  if (!fitted || !fitted.ours.evaluation.n) return <p className="text-xs text-muted-foreground text-center py-4">Not enough decided meetings to fit.</p>;
  const d = fitted.disagreement;
  const dRows = d ? d.rows.filter(r => bank === 'ALL' || r.bank === bank) : [];
  const from = fitted.ours.evaluation.from?.slice(0, 4);
  const call = (p: { hike: number; hold: number; cut: number }) => `${pct(p.hike)} / ${pct(p.hold)} / ${pct(p.cut)}`;
  return (
    <div className="rounded-md bg-surface p-3 space-y-3">
      <p className="text-[11px] text-muted-foreground">
        Two models fitted on the {fitted.fittedOn} Fed and ECB decisions since 2017, no AI, each judged walk-forward: every meeting since {from} is
        predicted only from the meetings before it. <span className="text-foreground">Our model</span> reads the published index (words and data,
        as on the Dashboard), the direction of the last move and the recent rate moves, as an input of their own. <span className="text-foreground">Market-implied</span> reads only the 6-month
        rate against the policy rate: what markets price, not our forecast.
      </p>
      <div className="grid md:grid-cols-2 gap-4">
        <ModelScore title="Our model" note="published index + last move + recent rate moves" ev={fitted.ours.evaluation} bank={bank} />
        {fitted.market
          ? <ModelScore title="Market-implied" note="6-month rate − policy rate" ev={fitted.market.evaluation} bank={bank} />
          : <p className="text-xs text-muted-foreground">Market rates could not be loaded, so there is no market-implied record.</p>}
      </div>
      {d && (
        <p className="text-[11px]">
          <span className="font-medium">When they disagreed</span> ({dRows.length} meetings): our model was right {dRows.filter(r => r.ours === r.outcome).length} times,
          the market {dRows.filter(r => r.market === r.outcome).length} times.
          {dRows.length > 0 && <span className="text-muted-foreground"> Latest: {dRows.slice(-3).reverse().map(r => `${r.date} ${r.bank === 'FED' ? 'Fed' : 'ECB'} ours ${r.ours}, market ${r.market} → ${r.outcome}`).join(' · ')}.</span>}
        </p>
      )}
      <div>
        <div className="grid grid-cols-12 gap-2 pb-1 text-[9px] uppercase tracking-wider text-muted-foreground border-b border-border">
          <div className="col-span-3">Meeting</div><div className="col-span-1">Outcome</div>
          <div className="col-span-3">Ours hike / hold / cut</div><div className="col-span-1">Ours</div>
          <div className="col-span-3">Market hike / hold / cut</div><div className="col-span-1">Market</div>
        </div>
        {visible.map(({ o, m }) => {
          const split = m && argmax(m.probs) !== argmax(o.probs);
          return (
            <div key={`${o.bank}-${o.date}`} className={cn('grid grid-cols-12 gap-2 py-1.5 border-b border-border/50 text-[11px] items-center', split && 'bg-prediction/5')}>
              <div className="col-span-3 font-mono">{o.date} <span className="text-[9px] text-muted-foreground">{o.bank === 'FED' ? 'Fed' : 'ECB'}</span></div>
              <div className={cn('col-span-1 capitalize', ACTION_CLS[o.outcome])}>{o.outcome}</div>
              <div className="col-span-3 font-mono text-muted-foreground">{call(o.probs)}</div>
              <div className={cn('col-span-1 font-semibold', o.hit ? 'text-signal-dovish' : 'text-signal-hawkish')}>{o.hit ? 'Hit' : 'Miss'}</div>
              <div className="col-span-3 font-mono text-muted-foreground">{m ? call(m.probs) : '—'}</div>
              <div className={cn('col-span-1 font-semibold', m?.hit ? 'text-signal-dovish' : 'text-signal-hawkish')}>{m ? (m.hit ? 'Hit' : 'Miss') : ''}</div>
            </div>
          );
        })}
        {footer}
        <p className="text-[10px] text-muted-foreground mt-1">Shaded rows: the two models picked different outcomes.</p>
      </div>
    </div>
  );
}

export function TrackRecordPanel() {
  const [bank, setBank] = useState<'FED' | 'ECB' | 'ALL'>('ALL');
  const { data: allItems } = useQuery({ queryKey: ['all-sentiment-items'], queryFn: () => getCachedSentimentItems() });
  // Fitted model: features known the day before each meeting; judged leave-one-out
  const { data: empirical, isLoading: fitting } = useFittedModel(allItems);

  return (
    <div className="rounded-lg border border-prediction/30 bg-card p-4 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Target className="w-4 h-4 text-prediction" />
          <h3 className="text-sm font-semibold">Track Record</h3>
        </div>
        <Tabs value={bank} onValueChange={v => setBank(v as 'FED' | 'ECB' | 'ALL')}>
          <TabsList className="h-7">
            <TabsTrigger value="ALL" className="text-xs px-3 h-6">All</TabsTrigger>
            <TabsTrigger value="FED" className="text-xs px-3 h-6">Fed</TabsTrigger>
            <TabsTrigger value="ECB" className="text-xs px-3 h-6">ECB</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>
      <p className="text-xs text-muted-foreground">
        Each model scored against the decisions that followed. Brier score: 0 is perfect, 2 is fully wrong;
        lower than "no change" means the model added information.
      </p>

      <FittedRecord fitted={empirical} bank={bank} loading={fitting || !allItems} />

      <p className="text-[11px] text-muted-foreground">
        The Gemini model&rsquo;s odds for the next decision were removed in December 2026: on its stored predictions (March to
        November 2026) it scored worse than market pricing, Brier 0.38 against 0.33 for the Fed and 0.61 against 0.50 for the ECB.
      </p>
    </div>
  );
}
