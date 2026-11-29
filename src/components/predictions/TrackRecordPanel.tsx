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
import { meetingFeatures, leaveOneOut, fitDecisionModel, predictDecision } from '@/lib/empirical-model';
import { getCachedSentimentItems } from '@/lib/api/sentiment';
import type { Item } from '@/lib/edge-signals';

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
  const empirical = useMemo(() => {
    if (!allItems?.length) return null;
    const items = allItems as unknown as Item[];
    const today = new Date().toISOString().slice(0, 10);
    const rows = CENTRAL_BANK_MEETINGS.filter(m => typeof m.bps === 'number').map(m => meetingFeatures(items, m.bank as 'FED' | 'ECB', m));
    const evaluation = leaveOneOut(rows, 1);
    const model = fitDecisionModel(rows, 1);
    const next = (['FED', 'ECB'] as const).map(b => {
      const m = CENTRAL_BANK_MEETINGS.find(x => x.bank === b && x.date > today);
      return m ? { bank: b, date: m.date, probs: predictDecision(model, meetingFeatures(items, b, m).x) } : null;
    }).filter(Boolean) as { bank: 'FED' | 'ECB'; date: string; probs: { hike: number; hold: number; cut: number } }[];
    return { evaluation, next };
  }, [allItems]);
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
        Every stored prediction scored against the decision that followed. Brier score: 0 is perfect, 2 is fully wrong;
        lower than "no change" means the model added information.
      </p>

      {isLoading ? <Skeleton className="h-32 w-full" /> : error ? (
        <p className="text-xs text-muted-foreground text-center py-6">Track record unavailable: {(error as Error).message}</p>
      ) : !s.meetings ? (
        <p className="text-xs text-muted-foreground text-center py-6">No decided meeting has a stored prediction yet.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
            <MetricCard label="Meetings" value={String(s.meetings)} sublabel="scored" />
            <MetricCard label="Hit rate" value={s.hitRate == null ? '—' : pct(s.hitRate)} sublabel="last call before decision" variant="prediction" />
            <MetricCard label="Brier (model)" value={fmt(s.brier)} sublabel={`week before: ${fmt(s.brierWeekBefore)}`} />
            <MetricCard label="Brier (no change)" value={fmt(s.brierHold)} sublabel={`persistence: ${fmt(s.brierPersist)}`} />
            <MetricCard label="Brier (market)" value={fmt(s.brierMarket)}
              sublabel={s.marketMeetings ? `model on same ${s.marketMeetings}: ${fmt(s.brierModelVsMarket)}` : 'stored from v7 on'} />
          </div>
          {beatsHold != null && (
            <p className={cn('text-[11px]', beatsHold ? 'text-signal-dovish' : 'text-signal-hawkish')}>
              {beatsHold ? 'The model beats the "no change" baseline.' : 'The model does not yet beat the "no change" baseline.'}
            </p>
          )}
          {empirical && empirical.evaluation.n > 0 && (
            <div className="rounded-md bg-surface p-3 space-y-2">
              <p className="text-xs font-medium">Fitted model (no AI)</p>
              <p className="text-[11px] text-muted-foreground">
                Two logistic regressions on what was known the day before each meeting: communications index, statistics index,
                policy anchor and the last-word shift. Each of the {empirical.evaluation.n} past meetings
                ({empirical.evaluation.moves} rate moves) is predicted by a model fitted on all the others.
              </p>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-xs">
                <div><p className="text-muted-foreground">Brier, out of sample</p><p className="font-mono font-semibold">{fmt(empirical.evaluation.brier)}</p></div>
                <div><p className="text-muted-foreground">"No change", same meetings</p><p className="font-mono">{fmt(empirical.evaluation.brierHold)}</p></div>
                <div><p className="text-muted-foreground">Hit rate</p><p className="font-mono">{empirical.evaluation.hitRate == null ? '—' : pct(empirical.evaluation.hitRate)}</p></div>
                <div><p className="text-muted-foreground">Next meetings (hike / hold / cut)</p>
                  {empirical.next.map(n => (
                    <p key={n.bank} className="font-mono text-[11px]">{n.bank === 'FED' ? 'Fed' : 'ECB'} {n.date.slice(5)}: {pct(n.probs.hike)} / {pct(n.probs.hold)} / {pct(n.probs.cut)}</p>
                  ))}
                </div>
              </div>
              <p className="text-[10px] text-muted-foreground">Small sample: treat as a second opinion next to the main model, and watch both scores as meetings accumulate.</p>
            </div>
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
