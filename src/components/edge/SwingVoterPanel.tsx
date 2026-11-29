import { useMemo, useState } from 'react';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Vote } from 'lucide-react';
import { cn } from '@/lib/utils';
import { swingVoterMap, type Item, type LatestDissent } from '@/lib/edge-signals';
import { EdgeCard, signed, toneClass } from './EdgeCard';

export function SwingVoterPanel({ items, asOf, fedDissent }: { items: Item[]; asOf: string; fedDissent?: LatestDissent | null }) {
  const [bank, setBank] = useState<'FED' | 'ECB'>('FED');
  const m = useMemo(() => swingVoterMap(items, bank, asOf, 120, 30, bank === 'FED' ? fedDissent : null), [items, bank, asOf, fedDissent]);
  const dissentTag = (d?: string | null) => d ? <span className={cn('ml-1 text-[9px] font-semibold', d === 'hike' ? 'text-signal-hawkish' : d === 'cut' ? 'text-signal-dovish' : '')}>dissent{d !== 'other' ? `: ${d}` : ''}</span> : null;
  const max = Math.max(0.3, ...m.voters.map(v => Math.abs(v.stance ?? 0)));

  return (
    <EdgeCard
      icon={Vote}
      title="2 · Swing-voter map"
      what={bank === 'FED'
        ? "This year's 12 FOMC voters placed by the tone of their own communications (last 120 days, recent ones weighted more). The median voter decides; voters near the median are the swing votes."
        : 'The ECB Governing Council placed by the tone of each member\'s own communications (last 120 days). Governors\' votes rotate monthly, but all of them attend and shape the decision.'}
      read="How to read it: 'to flip' is how many voters would have to cross from one side of neutral to the other for the majority lean to change. Distance from the median flags likely dissenters."
      right={
        <Tabs value={bank} onValueChange={v => setBank(v as 'FED' | 'ECB')}>
          <TabsList className="h-7">
            <TabsTrigger value="FED" className="text-xs px-3 h-6">Fed</TabsTrigger>
            <TabsTrigger value="ECB" className="text-xs px-3 h-6">ECB</TabsTrigger>
          </TabsList>
        </Tabs>
      }
    >
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
        <div><p className="text-muted-foreground">Median voter</p><p className="font-medium">{m.medianVoter ?? '—'}</p></div>
        <div><p className="text-muted-foreground">Median stance</p><p className={cn('font-mono font-semibold', toneClass(m.median))}>{signed(m.median)}</p></div>
        <div><p className="text-muted-foreground">Hawkish / dovish lean</p><p className="font-mono">{m.hawks} / {m.doves}</p></div>
        <div><p className="text-muted-foreground">Voters to flip the majority</p><p className="font-mono font-semibold">{m.toFlip ?? '—'}</p></div>
      </div>
      <div className="space-y-1">
        {m.voters.filter(v => v.stance != null).map(v => (
          <div key={v.name} className="grid grid-cols-12 gap-2 items-center text-[11px]">
            <div className="col-span-3 truncate">
              <span className={cn(v.name === m.medianVoter && 'font-semibold')}>{v.name}</span>
              {v.swing && <span className="ml-1 text-[9px] text-prediction">swing</span>}
              {dissentTag(v.dissent)}
            </div>
            <div className="col-span-6 relative h-3 bg-muted rounded">
              <div className="absolute top-0 bottom-0 left-1/2 w-px bg-muted-foreground/50" />
              <div
                className={cn('absolute top-0.5 bottom-0.5 rounded', (v.stance ?? 0) >= 0 ? 'bg-signal-hawkish' : 'bg-signal-dovish')}
                style={(v.stance ?? 0) >= 0
                  ? { left: '50%', width: `${(Math.abs(v.stance!) / max) * 50}%` }
                  : { right: '50%', width: `${(Math.abs(v.stance!) / max) * 50}%` }}
              />
            </div>
            <div className={cn('col-span-1 font-mono text-right', toneClass(v.stance))}>{signed(v.stance)}</div>
            <div className="col-span-2 text-muted-foreground text-[10px] text-right">n={v.n} · Δmed {signed(v.distance)}</div>
          </div>
        ))}
      </div>
      {m.silent.length > 0 && (
        <p className="text-[10px] text-muted-foreground">No scored communication in the window:{' '}
          {m.voters.filter(v => v.stance == null).map((v, i) => <span key={v.name}>{i ? ', ' : ''}{v.name}{dissentTag(v.dissent)}</span>)}
        </p>
      )}
      {bank === 'FED' && fedDissent?.dissenters && (
        <p className="text-[10px] text-muted-foreground">Dissents at the {fedDissent.meeting} decision: {fedDissent.dissenters}{fedDissent.preferred ? ` (preferred a ${fedDissent.preferred})` : ''}.</p>
      )}
    </EdgeCard>
  );
}
