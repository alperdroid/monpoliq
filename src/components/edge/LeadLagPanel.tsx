import { useMemo } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine, Cell } from 'recharts';
import { ArrowRightLeft } from 'lucide-react';
import { cn } from '@/lib/utils';
import { leadLag, type IndexPoint } from '@/lib/edge-signals';
import { EdgeCard, signed } from './EdgeCard';

export function LeadLagPanel({ fed, ecb }: { fed: IndexPoint[]; ecb: IndexPoint[] }) {
  const ll = useMemo(() => leadLag(fed, ecb, 8), [fed, ecb]);
  const lean = ll.latest?.eurusdLean ?? null;

  return (
    <EdgeCard
      icon={ArrowRightLeft}
      title="8 · Fed → ECB lead-lag"
      what="Correlation between weekly changes in Fed communication tone and ECB tone some weeks later, and the latest tone surprises (each bank's index against its own 4-week average)."
      read="How to read it: a clear bar at lag k means ECB tone tends to follow Fed tone k weeks later. The EUR/USD lean uses surprises, not levels: ECB surprising hawkish relative to the Fed leans EUR-positive."
    >
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
        <div><p className="text-muted-foreground">Strongest lag</p><p className="font-mono font-semibold">{ll.best ? `${ll.best.lag} wk (corr ${signed(ll.best.corr)})` : '—'}</p></div>
        <div><p className="text-muted-foreground">Fed surprise</p><p className="font-mono">{signed(ll.latest?.fedSurprise ?? null, 3)}</p></div>
        <div><p className="text-muted-foreground">ECB surprise</p><p className="font-mono">{signed(ll.latest?.ecbSurprise ?? null, 3)}</p></div>
        <div><p className="text-muted-foreground">EUR/USD lean</p>
          <p className={cn('font-mono font-semibold', lean == null ? '' : lean > 0.01 ? 'text-signal-dovish' : lean < -0.01 ? 'text-signal-hawkish' : '')}>
            {lean == null ? '—' : lean > 0.01 ? 'EUR-positive' : lean < -0.01 ? 'USD-positive' : 'Neutral'} <span className="text-muted-foreground">({signed(lean, 3)})</span>
          </p></div>
      </div>
      <div className="h-36">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={ll.byLag.map(b => ({ lag: `${b.lag}w`, corr: b.corr ?? 0 }))} margin={{ top: 5, right: 5, left: -20, bottom: 0 }}>
            <XAxis dataKey="lag" tick={{ fontSize: 9 }} stroke="hsl(var(--muted-foreground))" />
            <YAxis domain={[-1, 1]} tick={{ fontSize: 9 }} stroke="hsl(var(--muted-foreground))" />
            <Tooltip contentStyle={{ fontSize: 11, background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))' }} />
            <ReferenceLine y={0} stroke="hsl(var(--muted-foreground))" />
            <Bar dataKey="corr" name="Correlation">
              {ll.byLag.map(b => <Cell key={b.lag} fill={ll.best?.lag === b.lag ? 'hsl(var(--primary))' : 'hsl(var(--muted-foreground))'} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </EdgeCard>
  );
}
