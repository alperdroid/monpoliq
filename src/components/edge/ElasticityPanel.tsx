import { useMemo, useState } from 'react';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Gauge } from 'lucide-react';
import { cn } from '@/lib/utils';
import { reactionElasticity, type Item } from '@/lib/edge-signals';
import { EdgeCard, signed } from './EdgeCard';

export function ElasticityPanel({ items, asOf }: { items: Item[]; asOf: string }) {
  const [bank, setBank] = useState<'FED' | 'ECB'>('FED');
  const rows = useMemo(() => reactionElasticity(items, bank, asOf), [items, bank, asOf]);

  return (
    <EdgeCard
      icon={Gauge}
      title="6 · Reaction elasticity"
      what="How far communication tone moves in the two weeks after a data release, per unit of that release's hawkish/dovish score. Rising sensitivity to a series shows the bank's reaction function shifting before rates do."
      read="How to read it: a larger number means members react more strongly to that release. 'Change' compares the last 12 months with the 12 before; a big positive change on inflation data is an early hawkish regime signal."
      right={
        <Tabs value={bank} onValueChange={v => setBank(v as 'FED' | 'ECB')}>
          <TabsList className="h-7">
            <TabsTrigger value="FED" className="text-xs px-3 h-6">Fed</TabsTrigger>
            <TabsTrigger value="ECB" className="text-xs px-3 h-6">ECB</TabsTrigger>
          </TabsList>
        </Tabs>
      }
    >
      {!rows.length ? (
        <p className="text-xs text-muted-foreground py-4 text-center">Not enough scored releases with communications around them.</p>
      ) : (
        <div>
          <div className="grid grid-cols-12 gap-2 pb-1 text-[9px] uppercase tracking-wider text-muted-foreground border-b border-border">
            <div className="col-span-5">Release</div><div className="col-span-2">Releases</div><div className="col-span-2">Last 12m</div>
            <div className="col-span-1">Prior</div><div className="col-span-2">Change</div>
          </div>
          {rows.slice(0, 10).map(r => (
            <div key={r.metric} className="grid grid-cols-12 gap-2 py-1 border-b border-border/50 text-[11px]">
              <div className="col-span-5 truncate">{r.metric}</div>
              <div className="col-span-2 font-mono text-muted-foreground">{r.releases}</div>
              <div className="col-span-2 font-mono">{signed(r.recent)}</div>
              <div className="col-span-1 font-mono text-muted-foreground">{signed(r.earlier)}</div>
              <div className={cn('col-span-2 font-mono font-semibold', r.change == null ? 'text-muted-foreground' : r.change > 0.1 ? 'text-signal-hawkish' : r.change < -0.1 ? 'text-signal-dovish' : '')}>{signed(r.change)}</div>
            </div>
          ))}
        </div>
      )}
    </EdgeCard>
  );
}
