import { useMemo, useState } from 'react';
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine, CartesianGrid } from 'recharts';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Activity } from 'lucide-react';
import { cn } from '@/lib/utils';
import { tonePricingGap, type IndexPoint, type Obs } from '@/lib/edge-signals';
import { EdgeCard, signed, toneClass } from './EdgeCard';

export function TonePricingGapPanel({ index, yields, loading = false, source }: {
  index: Record<'FED' | 'ECB', IndexPoint[]>;
  yields: Record<'FED' | 'ECB', Obs[]> | null;
  loading?: boolean;
  /** Where the yields came from, shown under the chart. */
  source?: string;
}) {
  const [bank, setBank] = useState<'FED' | 'ECB'>('FED');
  const g = useMemo(() => (yields ? tonePricingGap(index[bank], yields[bank], 10) : null), [index, yields, bank]);
  const latest = g?.latest;

  return (
    <EdgeCard
      icon={Activity}
      title="1 · Tone–pricing gap"
      what="10-day change in the communications index against the 10-day change in the 2-year yield, each standardised. A positive gap means the committee's words turned more hawkish than market pricing did."
      read="How to read it: a gap above +1 or below −1 is unusual. The check below shows whether, in this sample, yields tended to move in the gap's direction over the following 10 days."
      right={
        <Tabs value={bank} onValueChange={v => setBank(v as 'FED' | 'ECB')}>
          <TabsList className="h-7">
            <TabsTrigger value="FED" className="text-xs px-3 h-6">Fed</TabsTrigger>
            <TabsTrigger value="ECB" className="text-xs px-3 h-6">ECB</TabsTrigger>
          </TabsList>
        </Tabs>
      }
    >
      {loading ? (
        <p className="text-xs text-muted-foreground py-4 text-center">Loading 2-year yields…</p>
      ) : !yields ? (
        <p className="text-xs text-muted-foreground py-4 text-center">Market history unavailable: neither the backend nor the Treasury / ECB sources answered.</p>
      ) : !g || !g.points.length ? (
        <p className="text-xs text-muted-foreground py-4 text-center">Not enough overlapping history yet.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
            <div><p className="text-muted-foreground">Gap now ({latest?.date})</p><p className={cn('font-mono text-lg font-semibold', toneClass(latest?.gap, 0.5))}>{signed(latest?.gap)}</p></div>
            <div><p className="text-muted-foreground">Δ tone, 10d</p><p className="font-mono">{signed(latest?.dTone, 3)}</p></div>
            <div><p className="text-muted-foreground">Δ 2-year yield, 10d</p><p className="font-mono">{signed(latest?.dYieldBp, 1)} bp</p></div>
            <div>
              <p className="text-muted-foreground">Did yields follow? ({g.samples} days)</p>
              <p className="font-mono">corr {signed(g.predictiveCorr)}{g.signHitRate != null ? ` · sign ${Math.round(g.signHitRate * 100)}%` : ''}</p>
            </div>
          </div>
          <div className="h-44">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={g.points.slice(-180)} margin={{ top: 5, right: 5, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="date" tick={{ fontSize: 9 }} stroke="hsl(var(--muted-foreground))" minTickGap={40} />
                <YAxis tick={{ fontSize: 9 }} stroke="hsl(var(--muted-foreground))" />
                <Tooltip contentStyle={{ fontSize: 11, background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))' }} />
                <ReferenceLine y={0} stroke="hsl(var(--muted-foreground))" />
                <ReferenceLine y={1} stroke="hsl(var(--muted-foreground))" strokeDasharray="2 4" />
                <ReferenceLine y={-1} stroke="hsl(var(--muted-foreground))" strokeDasharray="2 4" />
                <Line type="monotone" dataKey="gap" name="Gap (z)" stroke="hsl(var(--primary))" dot={false} strokeWidth={1.5} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          {source && <p className="text-[10px] text-muted-foreground">2-year yields: {source}</p>}
        </>
      )}
    </EdgeCard>
  );
}
