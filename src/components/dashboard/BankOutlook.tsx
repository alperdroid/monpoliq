import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { AreaChart, Area, ResponsiveContainer, YAxis, ReferenceLine, Tooltip } from 'recharts';
import { ArrowRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Skeleton } from '@/components/ui/skeleton';
import { publishedIndex } from '@/lib/scoring-weights';
import {
  indexSeries, lastWordBeforeBlackout, swingVoterMap, addDays, type Item, type LatestDissent,
} from '@/lib/edge-signals';
import { CENTRAL_BANK_MEETINGS } from '@/data/meeting-schedule';
import { argmax, type Probs } from '@/lib/track-record';

type Bank = 'FED' | 'ECB';

const NAME: Record<Bank, string> = { FED: 'Federal Reserve', ECB: 'European Central Bank' };
const signed = (x: number | null | undefined, d = 2) => (x == null ? '—' : `${x > 0 ? '+' : ''}${x.toFixed(d)}`);
export const stanceText = (v: number) => (v > 0.3 ? 'Hawkish' : v > 0.1 ? 'Leaning hawkish' : v < -0.3 ? 'Dovish' : v < -0.1 ? 'Leaning dovish' : 'Neutral');
export const toneClass = (v: number | null | undefined, band = 0.1) =>
  v == null ? 'text-muted-foreground' : v > band ? 'text-signal-hawkish' : v < -band ? 'text-signal-dovish' : 'text-foreground';
const shortDate = (d: string) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const daysBetween = (a: string, b: string) => Math.round((new Date(b).getTime() - new Date(a).getTime()) / 86400000);
const actionText = (bps: number) => (bps > 0 ? `Hike +${bps}bp` : bps < 0 ? `Cut ${bps}bp` : 'Hold');

/** Hike / hold / cut as one stacked bar with the numbers under it. */
export function OddsBar({ probs }: { probs: Probs }) {
  const parts: [keyof Probs, string, string][] = [
    ['hike', 'Hike', 'bg-signal-hawkish'], ['hold', 'Hold', 'bg-muted-foreground/40'], ['cut', 'Cut', 'bg-signal-dovish'],
  ];
  return (
    <div className="space-y-1.5">
      <div className="flex h-2 w-full overflow-hidden rounded-full bg-muted">
        {parts.map(([k, , c]) => <div key={k} className={c} style={{ width: `${probs[k] * 100}%` }} />)}
      </div>
      <div className="flex justify-between text-xs">
        {parts.map(([k, label]) => (
          <span key={k} className={cn('font-mono', k === 'hike' ? 'text-signal-hawkish' : k === 'cut' ? 'text-signal-dovish' : 'text-foreground')}>
            <span className="text-muted-foreground font-sans mr-1">{label}</span>{Math.round(probs[k] * 100)}%
          </span>
        ))}
      </div>
    </div>
  );
}

function Stat({ label, value, sub, className }: { label: string; value: React.ReactNode; sub?: React.ReactNode; className?: string }) {
  return (
    <div className="min-w-0">
      <p className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className={cn('text-sm font-mono font-semibold truncate', className)}>{value}</p>
      {sub && <p className="text-[10px] text-muted-foreground truncate">{sub}</p>}
    </div>
  );
}

interface Props {
  bank: Bank;
  items: Item[];
  today: string;
  /** Our model's odds (the published index + last move). */
  odds: Probs | null | undefined;
  /** Market-implied odds (6-month rate). */
  marketOdds?: Probs | null;
  oddsLoading: boolean;
  dissent?: LatestDissent | null;
}

/** One bank at a glance: the published index, its trend, the next decision and the edge signals around it. */
export function BankOutlook({ bank, items, today, odds, marketOdds, oddsLoading, dissent }: Props) {
  const view = useMemo(() => {
    const idx = publishedIndex(items, bank, new Date(today + 'T23:59:59Z'));
    const series = indexSeries(items, bank, addDays(today, -182), today, 7);
    const monthAgo = series.find(p => p.date >= addDays(today, -30));
    const next = CENTRAL_BANK_MEETINGS.find(m => m.bank === bank && m.date > today);
    const last = [...CENTRAL_BANK_MEETINGS].reverse().find(m => m.bank === bank && m.date <= today && typeof m.bps === 'number');
    const lw = next ? lastWordBeforeBlackout(items, bank, next) : null;
    const voters = swingVoterMap(items, bank, today, 120, 30, bank === 'FED' ? dissent : null);
    return { idx, series, change: monthAgo ? idx.avg - monthAgo.headline : null, next, last, lw, voters };
  }, [items, bank, today, dissent]);

  const { idx, series, change, next, last, lw, voters } = view;
  const quiet = lw && today >= lw.blackoutStart;
  const lastDissent = bank === 'FED' && dissent && last && dissent.meeting === last.date ? dissent : null;

  return (
    <div className="rounded-xl border border-border bg-card shadow-sm flex flex-col">
      <div className="flex items-start justify-between gap-3 p-4 pb-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className={cn('w-2 h-2 rounded-full', bank === 'FED' ? 'bg-primary' : 'bg-prediction')} />
            <h2 className="text-sm font-semibold">{NAME[bank]}</h2>
          </div>
          <p className={cn('text-xs mt-0.5', toneClass(idx.avg))}>{stanceText(idx.avg)}</p>
        </div>
        {next && (
          <div className="text-right">
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Next decision</p>
            <p className="text-sm font-medium">{shortDate(next.date)} <span className="text-xs text-muted-foreground font-normal">· in {daysBetween(today, next.date)} days</span></p>
          </div>
        )}
      </div>

      <div className="grid grid-cols-[auto_1fr] items-end gap-4 px-4 pt-3">
        <div>
          <p className={cn('text-4xl font-mono font-semibold leading-none', toneClass(idx.avg))}>{signed(idx.avg, 3)}</p>
          <p className="text-[11px] text-muted-foreground mt-1.5">
            <span className={cn('font-mono', toneClass(change, 0.02))}>{signed(change)}</span> over 30 days
          </p>
        </div>
        <div className="h-16 min-w-0" aria-label="Index, last 6 months">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={series} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
              <YAxis hide domain={['dataMin - 0.05', 'dataMax + 0.05']} />
              <ReferenceLine y={0} stroke="hsl(var(--border))" />
              <Tooltip
                formatter={(v: number) => [signed(v, 3), 'Index']}
                labelFormatter={(_, p) => (p?.[0]?.payload?.date ?? '')}
                contentStyle={{ backgroundColor: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: 6, fontSize: 11 }}
              />
              <Area type="monotone" dataKey="headline" stroke={bank === 'FED' ? 'hsl(var(--primary))' : 'hsl(var(--prediction))'}
                fill={bank === 'FED' ? 'hsl(var(--primary) / 0.12)' : 'hsl(var(--prediction) / 0.12)'} strokeWidth={2} isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-3 px-4 py-3 mt-3 border-y border-border bg-surface/50">
        <Stat label="Words" value={idx.text.n ? signed(idx.text.avg) : '—'} className={toneClass(idx.text.n ? idx.text.avg : null)} sub={`${idx.text.n} comms · 45d`} />
        <Stat label="Data" value={idx.stats.n ? signed(idx.stats.avg) : '—'} className={toneClass(idx.stats.n ? idx.stats.avg : null)} sub={`${idx.stats.n} releases · 60d`} />
        <Stat label="Actions" value={signed(idx.anchor.score)} className={toneClass(idx.anchor.score)}
          sub={`${idx.anchor.net_bps > 0 ? '+' : ''}${idx.anchor.net_bps}bp · 180d`} />
      </div>

      <div className="p-4 space-y-2">
        <div className="flex items-baseline justify-between">
          <p className="text-xs font-medium">Odds at the next decision</p>
          <span className="text-[10px] text-muted-foreground">fitted on decisions since 2017 · no AI</span>
        </div>
        {oddsLoading ? <Skeleton className="h-8 w-full" /> : odds ? (
          <div className="space-y-2">
            <div><p className="text-[10px] text-muted-foreground mb-0.5">Our model · the index above + last move</p><OddsBar probs={odds} /></div>
            {marketOdds && <div><p className="text-[10px] text-muted-foreground mb-0.5">Market-implied · 6-month rate</p><OddsBar probs={marketOdds} /></div>}
            {marketOdds && argmax(odds) !== argmax(marketOdds) && (
              <p className="text-[11px] rounded bg-prediction/10 px-2 py-1">Our model and the market disagree: ours says {argmax(odds)}, the market {argmax(marketOdds)}.</p>
            )}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">Not enough decided meetings to fit.</p>
        )}
      </div>

      <div className="grid grid-cols-3 gap-3 px-4 pb-4">
        <Stat
          label={quiet ? (bank === 'FED' ? 'Last word · blackout' : 'Last word · quiet') : lw && today >= lw.windowStart ? 'Last word · open' : 'Last word'}
          value={lw?.lastWord != null ? signed(lw.lastWord) : '—'}
          className={toneClass(lw?.lastWord)}
          sub={lw?.shift != null
            ? <>shift <span className={toneClass(lw.shift, 0.05)}>{signed(lw.shift)}</span> · n={lw.n}</>
            : lw ? `window ${shortDate(lw.windowStart)}–${shortDate(addDays(lw.blackoutStart, -1))}` : undefined}
        />
        <Stat
          label="Median voter"
          value={voters.medianVoter ? voters.medianVoter.split(' ').slice(-1)[0] : '—'}
          sub={voters.median != null ? <><span className={toneClass(voters.median)}>{signed(voters.median)}</span> · {voters.toFlip ?? '—'} to flip</> : undefined}
        />
        <Stat
          label="Last decision"
          value={last ? actionText(last.bps!) : '—'}
          sub={last ? (lastDissent?.dissenters
            ? <span className="text-signal-hawkish">{shortDate(last.date)} · dissent: {lastDissent.dissenters.split(',').map(s => s.trim().split(' ').slice(-1)[0]).join(', ')}</span>
            : shortDate(last.date)) : undefined}
        />
      </div>

      <Link to="/edge" className="mt-auto flex items-center justify-end gap-1 border-t border-border px-4 py-2 text-[11px] text-primary hover:bg-surface/60 transition-colors rounded-b-xl">
        Edge signals <ArrowRight className="w-3 h-3" />
      </Link>
    </div>
  );
}
