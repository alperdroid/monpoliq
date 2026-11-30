import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { cn } from '@/lib/utils';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { MetricCard } from '@/components/analytics/MetricCard';
import { Target } from 'lucide-react';
import { CENTRAL_BANK_MEETINGS } from '@/data/meeting-schedule';
import { buildTrackRecord, summarize, fromCacheRows, type MeetingRecord } from '@/lib/track-record';
import { useFittedModel, type FittedOutlook } from '@/hooks/useFittedModel';
import { FEATURE_LABEL } from '@/lib/empirical-model';
import { ANCHOR_PARAMS } from '@/lib/scoring-weights';
import { useShowMore } from '@/components/analytics/ShowMore';
import { getCachedSentimentItems } from '@/lib/api/sentiment';

const FIELDS = [
  'created_at',
  'version:predictions->>model_version',
  ...['fed', 'ecb'].flatMap(b => [
    `${b}_hike:predictions->${b}->>hike_probability`,
    `${b}_hold:predictions->${b}->>hold_probability`,
    `${b}_cut:predictions->${b}->>cut_probability`,
    `${b}_mkt_hike:predictions->market_snapshot->${b}->>hike`,
    `${b}_mkt_hold:predictions->market_snapshot->${b}->>hold`,
    `${b}_mkt_cut:predictions->market_snapshot->${b}->>cut`,
  ]),
].join(',');

/** Every stored prediction (probabilities only), paged past the 1000-row response cap. */
async function fetchStoredPredictions() {
  const rows: Record<string, unknown>[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from('prediction_cache').select(FIELDS)
      .order('created_at', { ascending: true }).range(from, from + 999);
    if (error) throw new Error(error.message);
    rows.push(...((data ?? []) as unknown as Record<string, unknown>[]));
    if (!data || data.length < 1000) break;
  }
  return fromCacheRows(rows);
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
const fmt = (x: number | null, d = 3) => (x == null ? '—' : x.toFixed(d));

function RecordRow({ r }: { r: MeetingRecord }) {
  const f = r.final!;
  return (
    <div className="grid grid-cols-12 gap-2 py-1.5 border-b border-border/50 text-[11px] items-center">
      <div className="col-span-2 font-mono">{r.date} <span className="text-[9px] text-muted-foreground">{r.bank === 'FED' ? 'Fed' : 'ECB'}</span></div>
      <div className="col-span-2 capitalize">{r.outcome}{r.bps ? ` ${r.bps > 0 ? '+' : ''}${r.bps}bp` : ''}</div>
      <div className="col-span-3 font-mono text-muted-foreground">
        {pct(f.probs.hike)} / {pct(f.probs.hold)} / {pct(f.probs.cut)}
        <span className="ml-1 text-[9px]">({f.daysBefore}d before)</span>
      </div>
      <div className={cn('col-span-1 font-semibold', f.hit ? 'text-signal-dovish' : 'text-signal-hawkish')}>{f.hit ? 'Hit' : 'Miss'}</div>
      <div className="col-span-1 font-mono">{f.brier.toFixed(2)}</div>
      <div className="col-span-1 font-mono text-muted-foreground">{r.baselineHold.toFixed(2)}</div>
      <div className="col-span-2 font-mono text-muted-foreground">{f.market ? `${f.market.brier.toFixed(2)}` : '—'}</div>
    </div>
  );
}

const signedW = (v: number) => `${v > 0 ? '+' : ''}${v.toFixed(1)}`;

/** The fitted model's walk-forward record: what it would have said before each meeting, from earlier meetings only. */
function FittedRecord({ fitted, bank, loading }: { fitted: FittedOutlook | undefined; bank: 'FED' | 'ECB' | 'ALL'; loading: boolean }) {
  const rows = useMemo(() => (fitted?.evaluation.rows ?? []).filter(r => bank === 'ALL' || r.bank === bank).slice().reverse(), [fitted, bank]);
  const { visible, footer } = useShowMore(rows, 12, bank);
  if (loading) return <Skeleton className="h-40 w-full" />;
  if (!fitted || !fitted.evaluation.n) return <p className="text-xs text-muted-foreground text-center py-4">Not enough decided meetings to fit.</p>;
  const n = rows.length, moves = rows.filter(r => r.outcome !== 'hold');
  const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const b = mean(rows.map(r => r.brier)), bh = mean(rows.map(r => (r.outcome === 'hold' ? 0 : 2)));
  const hit = mean(rows.map(r => (r.hit ? 1 : 0)));
  return (
    <div className="rounded-md bg-surface p-3 space-y-3">
      <div>
        <p className="text-xs font-medium">Fitted model (no AI)</p>
        <p className="text-[11px] text-muted-foreground">
          Logistic regressions fitted on {fitted.fittedOn} Fed and ECB decisions since 2017, on what was known the day before each meeting:
          {' '}{fitted.features.map(f => FEATURE_LABEL[f]).join(', ')}.
          {!fitted.withRates && ' Market rates could not be loaded, so this fit runs without the 6-month rate.'}
          {' '}Recent rate actions fade with a half-life the model picks from the meetings it has seen (now {fitted.halfLife} days; the
          published index uses {ANCHOR_PARAMS.half_life_days}). Walk-forward: each meeting since {fitted.evaluation.from?.slice(0, 4)} is predicted by a model fitted
          only on the meetings before it, half-life included; 2017 is the first year to learn from.
        </p>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-xs">
        <div><p className="text-muted-foreground">Brier, walk-forward</p><p className="font-mono font-semibold">{fmt(b)}</p></div>
        <div><p className="text-muted-foreground">"No change", same meetings</p><p className="font-mono">{fmt(bh)}</p></div>
        <div><p className="text-muted-foreground">Hit rate</p><p className="font-mono">{hit == null ? '—' : pct(hit)} <span className="text-[10px] text-muted-foreground">of {n}</span></p></div>
        <div><p className="text-muted-foreground">Moves called</p><p className="font-mono">{moves.filter(r => r.hit).length} of {moves.length}</p></div>
      </div>
      <p className="text-[10px] text-muted-foreground">
        Weights in the full fit (standardised; hike / cut): {fitted.drivers.map(d => `${FEATURE_LABEL[d.feature]} ${signedW(d.hike)} / ${signedW(d.cut)}`).join(' · ')}.
        Each weight holds the other inputs fixed, so a small one with an unexpected sign adds little.
      </p>
      <div>
        <div className="grid grid-cols-12 gap-2 pb-1 text-[9px] uppercase tracking-wider text-muted-foreground border-b border-border">
          <div className="col-span-3">Meeting</div><div className="col-span-2">Outcome</div>
          <div className="col-span-4">Call hike / hold / cut</div><div className="col-span-1">Result</div><div className="col-span-2">Brier</div>
        </div>
        {visible.map(r => (
          <div key={`${r.bank}-${r.date}`} className="grid grid-cols-12 gap-2 py-1.5 border-b border-border/50 text-[11px] items-center">
            <div className="col-span-3 font-mono">{r.date} <span className="text-[9px] text-muted-foreground">{r.bank === 'FED' ? 'Fed' : 'ECB'}</span></div>
            <div className={cn('col-span-2 capitalize', r.outcome === 'hike' ? 'text-signal-hawkish' : r.outcome === 'cut' ? 'text-signal-dovish' : '')}>{r.outcome}</div>
            <div className="col-span-4 font-mono text-muted-foreground">{pct(r.probs.hike)} / {pct(r.probs.hold)} / {pct(r.probs.cut)}</div>
            <div className={cn('col-span-1 font-semibold', r.hit ? 'text-signal-dovish' : 'text-signal-hawkish')}>{r.hit ? 'Hit' : 'Miss'}</div>
            <div className="col-span-2 font-mono">{r.brier.toFixed(2)}</div>
          </div>
        ))}
        {footer}
      </div>
    </div>
  );
}

export function TrackRecordPanel() {
  const [bank, setBank] = useState<'FED' | 'ECB' | 'ALL'>('ALL');
  const { data: preds, isLoading, error } = useQuery({
    queryKey: ['prediction-track-record'],
    queryFn: fetchStoredPredictions,
    staleTime: 1000 * 60 * 60,
  });

  const records = useMemo(() => buildTrackRecord(preds ?? [], CENTRAL_BANK_MEETINGS), [preds]);
  const { data: allItems } = useQuery({ queryKey: ['all-sentiment-items'], queryFn: () => getCachedSentimentItems() });
  // Fitted model: features known the day before each meeting; judged leave-one-out
  const { data: empirical, isLoading: fitting } = useFittedModel(allItems);
  const shown = records.filter(r => bank === 'ALL' || r.bank === bank);
  const s = summarize(shown);
  const beatsHold = s.brier != null && s.brierHold != null ? s.brier < s.brierHold : null;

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

      <p className="text-xs font-medium pt-1">AI model (Gemini): every stored prediction</p>
      {isLoading ? <Skeleton className="h-32 w-full" /> : error ? (
        <p className="text-xs text-muted-foreground text-center py-6">Track record unavailable: {(error as Error).message}</p>
      ) : !s.meetings ? (
        <p className="text-xs text-muted-foreground text-center py-6">No decided meeting has a stored prediction yet.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
            <MetricCard label="Meetings" value={String(s.meetings)} sublabel="scored" />
            <MetricCard label="Hit rate" value={s.hitRate == null ? '—' : pct(s.hitRate)} sublabel="last call before decision" variant="prediction" />
            <MetricCard label="Brier (AI)" value={fmt(s.brier)} sublabel={`week before: ${fmt(s.brierWeekBefore)}`} />
            <MetricCard label="Brier (no change)" value={fmt(s.brierHold)} sublabel={`persistence: ${fmt(s.brierPersist)}`} />
            <MetricCard label="Brier (market)" value={fmt(s.brierMarket)}
              sublabel={s.marketMeetings ? `model on same ${s.marketMeetings}: ${fmt(s.brierModelVsMarket)}` : 'stored from v7 on'} />
          </div>
          {beatsHold != null && (
            <p className={cn('text-[11px]', beatsHold ? 'text-signal-dovish' : 'text-signal-hawkish')}>
              {beatsHold ? 'The AI model beats the "no change" baseline.' : 'The AI model does not yet beat the "no change" baseline.'}
            </p>
          )}
          <div>
            <div className="grid grid-cols-12 gap-2 pb-1 text-[9px] uppercase tracking-wider text-muted-foreground border-b border-border">
              <div className="col-span-2">Meeting</div><div className="col-span-2">Outcome</div>
              <div className="col-span-3">Final call hike / hold / cut</div><div className="col-span-1">Result</div>
              <div className="col-span-1">Brier</div><div className="col-span-1">Hold</div><div className="col-span-2">Market</div>
            </div>
            {shown.map(r => <RecordRow key={`${r.bank}-${r.date}`} r={r} />)}
          </div>
        </>
      )}
    </div>
  );
}
