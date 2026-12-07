import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeftRight, ChevronDown, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Skeleton } from '@/components/ui/skeleton';
import { getCachedSentimentItems } from '@/lib/api/sentiment';
import { speechShifts, SHIFT_RATIO, MIN_GAP, WINDOW_DAYS, PEER_DAYS, MIN_POLICY_SHARE, type SpeechShift, type SpeechDoc } from '@/lib/speech-shifts';
import type { Item } from '@/lib/edge-signals';

// Tone shifts in members' monetary-policy speeches, computed from the frozen scores (src/lib/speech-shifts.ts; no AI).

const signed = (x: number) => `${x > 0 ? '+' : ''}${x.toFixed(2)}`;
const tone = (x: number) => (x > 0.05 ? 'text-signal-hawkish' : x < -0.05 ? 'text-signal-dovish' : 'text-signal-neutral');
const dayMonth = (d: string) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

function Doc({ label, d }: { label: string; d: SpeechDoc }) {
  return (
    <div className="min-w-0 space-y-1">
      <p className="text-[10px] text-muted-foreground uppercase">{label} · {dayMonth(d.date)} · <span className={cn('font-mono normal-case', tone(d.score))}>{signed(d.score)}</span></p>
      <p className="text-xs font-medium leading-snug">
        {d.url ? <a href={d.url} target="_blank" rel="noreferrer" className="hover:underline">{d.title}</a> : d.title}
      </p>
      {d.sentence && <p className="text-[11px] text-muted-foreground leading-relaxed">&ldquo;{d.sentence.length > 260 ? d.sentence.slice(0, 260) + '…' : d.sentence}&rdquo;</p>}
    </div>
  );
}

function Flag({ s }: { s: SpeechShift }) {
  const [open, setOpen] = useState(false);
  const dir = s.change > 0 ? 'more hawkish' : 'more dovish';
  const usual = s.usualFrom === 'member' ? 'this member’s usual' : 'the usual (too few speeches of their own)';
  return (
    <div className="rounded-md border border-border bg-surface/50 overflow-hidden">
      <button onClick={() => setOpen(!open)} className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-surface transition-colors">
        <span className={cn('w-1.5 h-1.5 rounded-full flex-shrink-0', s.ratio >= 5 ? 'bg-signal-hawkish' : 'bg-signal-neutral')} />
        <span className="text-xs font-medium flex-shrink-0">{s.member}</span>
        <span className="text-[10px] rounded px-1.5 py-0.5 bg-muted text-muted-foreground flex-shrink-0">{s.kind === 'shift' ? 'Shift' : 'Apart from colleagues'}</span>
        <span className="text-[11px] text-muted-foreground truncate flex-1">
          {dayMonth(s.later.date)}: {dir}, {s.ratio}× {s.kind === 'shift' ? 'the usual change' : 'the usual distance'}
        </span>
        {open ? <ChevronDown className="w-3 h-3 text-muted-foreground flex-shrink-0" /> : <ChevronRight className="w-3 h-3 text-muted-foreground flex-shrink-0" />}
      </button>
      {open && (
        <div className="px-3 pb-3 pt-2 border-t border-border/50 space-y-2">
          {s.kind === 'shift' && s.earlier ? (
            <>
              <div className="grid sm:grid-cols-2 gap-3">
                <Doc label="Previous speech" d={s.earlier} />
                <Doc label="This speech" d={s.later} />
              </div>
              <p className="text-[11px] text-muted-foreground">
                Score {signed(s.reference)} → {signed(s.later.score)} ({signed(s.change)}): {s.ratio} times {usual} change between consecutive
                speeches ({s.usual.toFixed(2)}). The quotes are the scorer&rsquo;s own most hawkish or dovish sentence of each speech.
              </p>
            </>
          ) : (
            <>
              <Doc label="This speech" d={s.later} />
              <p className="text-[11px] text-muted-foreground">
                {signed(s.later.score)} against the median of colleagues&rsquo; speeches in the {PEER_DAYS} days before ({signed(s.reference)},
                {' '}{s.peers} speeches): a distance of {Math.abs(s.change).toFixed(2)}, {s.ratio} times {usual} distance ({s.usual.toFixed(2)}).
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}

export function SpeechShifts({ bank }: { bank: 'FED' | 'ECB' }) {
  const { data: items, isLoading, error } = useQuery({ queryKey: ['all-sentiment-items'], queryFn: () => getCachedSentimentItems(), staleTime: 1000 * 60 * 10 });
  const today = new Date().toISOString().slice(0, 10);
  const res = useMemo(() => (items ? speechShifts(items as unknown as Item[], bank, today) : null), [items, bank, today]);
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <ArrowLeftRight className="w-4 h-4 text-primary" />
        <h4 className="text-xs font-semibold">{bank} tone shifts</h4>
        {res && <span className="text-[10px] bg-muted px-1.5 py-0.5 rounded-full font-mono">{res.shifts.length}</span>}
      </div>
      {isLoading ? <Skeleton className="h-16 w-full" /> : error || !res ? (
        <p className="text-xs text-muted-foreground py-3 text-center">Communications could not be loaded.</p>
      ) : (
        <>
          {res.shifts.length ? (
            <div className="space-y-1">{res.shifts.map((s, i) => <Flag key={`${s.member}-${s.kind}-${s.later.date}-${i}`} s={s} />)}</div>
          ) : (
            <p className="text-xs text-muted-foreground py-2">No member&rsquo;s tone moved far beyond their usual range in the last {WINDOW_DAYS} days.</p>
          )}
          <p className="text-[10px] text-muted-foreground">
            {res.speeches} monetary-policy speeches by {res.members} members in the last {WINDOW_DAYS} days. Flagged when a speech&rsquo;s score differs from the
            member&rsquo;s previous one, or from colleagues&rsquo; median, by more than {SHIFT_RATIO} times that member&rsquo;s usual amount and at least {MIN_GAP}.
            Speeches mostly about other subjects (structural, financial-stability, operational; under {Math.round(MIN_POLICY_SHARE * 100)}% of sentences on
            policy or inflation) are left out. Scores are of whole speeches, so a change of subject can still show up as a shift: read the titles.
          </p>
        </>
      )}
    </div>
  );
}
