import { useMemo, useState } from 'react';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Hourglass } from 'lucide-react';
import { cn } from '@/lib/utils';
import { lastWordBeforeBlackout, lastWordHitRate, type Item } from '@/lib/edge-signals';
import { CENTRAL_BANK_MEETINGS } from '@/data/meeting-schedule';
import { EdgeCard, signed, toneClass } from './EdgeCard';

export function LastWordPanel({ items, asOf }: { items: Item[]; asOf: string }) {
  const [bank, setBank] = useState<'FED' | 'ECB'>('FED');
  const { rows, upcoming, hit } = useMemo(() => {
    const ms = CENTRAL_BANK_MEETINGS.filter(m => m.bank === bank);
    const past = ms.filter(m => m.date <= asOf && typeof m.bps === 'number').slice(-8);
    const next = ms.find(m => m.date > asOf);
    const rows = past.map(m => lastWordBeforeBlackout(items, bank, m)).reverse();
    return { rows, upcoming: next ? lastWordBeforeBlackout(items, bank, next) : null, hit: lastWordHitRate(rows) };
  }, [items, bank, asOf]);

  const action = (bps?: number) => (bps == null ? '—' : bps > 0 ? `Hike +${bps}` : bps < 0 ? `Cut ${bps}` : 'Hold');
  const status = upcoming
    ? asOf >= upcoming.blackoutStart ? `in the ${bank === 'FED' ? 'blackout' : 'quiet period'} since ${upcoming.blackoutStart}` : `${bank === 'FED' ? 'blackout' : 'quiet period'} starts ${upcoming.blackoutStart}`
    : null;

  return (
    <EdgeCard
      icon={Hourglass}
      title="3 · Last word before the blackout"
      what={bank === 'FED'
        ? 'Voters\' tone in the 14 days before the Fed blackout (from the second Saturday before the meeting), against their tone in the 30 days before that. This is where guidance for the meeting gets placed.'
        : 'Governing Council tone in the 14 days before the ECB quiet period (one week before the meeting), with Lane\'s pre-meeting speeches shown separately.'}
      read={`Track record: the shift's direction matched the decision at ${hit.total ? `${hit.hits} of ${hit.total} rate moves` : 'no rate move yet in the window'}.`}
      right={
        <Tabs value={bank} onValueChange={v => setBank(v as 'FED' | 'ECB')}>
          <TabsList className="h-7">
            <TabsTrigger value="FED" className="text-xs px-3 h-6">Fed</TabsTrigger>
            <TabsTrigger value="ECB" className="text-xs px-3 h-6">ECB</TabsTrigger>
          </TabsList>
        </Tabs>
      }
    >
      {upcoming && (
        <div className="rounded-md bg-surface p-3 text-xs grid grid-cols-2 md:grid-cols-4 gap-2">
          <div><p className="text-muted-foreground">Next meeting</p><p className="font-mono">{upcoming.meeting}</p><p className="text-[10px] text-muted-foreground">{status}</p></div>
          <div><p className="text-muted-foreground">Last word</p><p className={cn('font-mono font-semibold', toneClass(upcoming.lastWord))}>{signed(upcoming.lastWord)}</p><p className="text-[10px] text-muted-foreground">n={upcoming.n}</p></div>
          <div><p className="text-muted-foreground">Shift vs prior month</p><p className={cn('font-mono font-semibold', toneClass(upcoming.shift))}>{signed(upcoming.shift)}</p></div>
          <div><p className="text-muted-foreground">{bank === 'ECB' ? 'Lane preview' : 'Speakers'}</p>
            <p className="text-[11px]">{bank === 'ECB' ? signed(upcoming.lane) : (upcoming.speakers.join(', ') || '—')}</p></div>
        </div>
      )}
      <div>
        <div className="grid grid-cols-12 gap-2 pb-1 text-[9px] uppercase tracking-wider text-muted-foreground border-b border-border">
          <div className="col-span-2">Meeting</div><div className="col-span-2">Decision</div><div className="col-span-2">Last word</div>
          <div className="col-span-2">Shift</div><div className="col-span-1">n</div><div className="col-span-3">{bank === 'ECB' ? 'Lane' : 'Speakers'}</div>
        </div>
        {rows.map(r => (
          <div key={r.meeting} className="grid grid-cols-12 gap-2 py-1 border-b border-border/50 text-[11px]">
            <div className="col-span-2 font-mono">{r.meeting}</div>
            <div className="col-span-2">{action(r.bps)}</div>
            <div className={cn('col-span-2 font-mono', toneClass(r.lastWord))}>{signed(r.lastWord)}</div>
            <div className={cn('col-span-2 font-mono', toneClass(r.shift))}>{signed(r.shift)}</div>
            <div className="col-span-1 font-mono text-muted-foreground">{r.n}</div>
            <div className="col-span-3 truncate text-muted-foreground">{bank === 'ECB' ? signed(r.lane) : r.speakers.join(', ')}</div>
          </div>
        ))}
      </div>
    </EdgeCard>
  );
}
