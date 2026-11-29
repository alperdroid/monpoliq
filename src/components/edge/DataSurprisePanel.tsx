import { useMemo, useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine, Cell } from 'recharts';
import { Gauge } from 'lucide-react';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import { dataSurprise } from '@/lib/data-surprise';
import type { Item } from '@/lib/edge-signals';
import { EdgeCard, signed, toneClass } from './EdgeCard';

type Bank = 'FED' | 'ECB';
const shortDate = (d: string) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const month = (d: string) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });
const num = (x: number) => (Math.abs(x) >= 100 ? x.toFixed(0) : x.toFixed(2));

export function DataSurprisePanel({ items, asOf }: { items: Item[]; asOf: string }) {
  const [bank, setBank] = useState<Bank>('FED');
  const s = useMemo(() => dataSurprise(items, bank, asOf), [items, bank, asOf]);
  const reading = s.index == null ? 'Not enough history to measure'
    : s.index > 0.15 ? 'Data coming in hotter than their recent trend'
    : s.index < -0.15 ? 'Data coming in cooler than their recent trend' : 'Data broadly in line with their recent trend';

  return (
    <EdgeCard
      icon={Gauge}
      title="9 · Data surprise"
      what="How the latest release of each economic series compares with its own previous print, scaled by that series' usual month-to-month change. Separate from the index, which reads the level of each release: steady high inflation is hawkish for the index but no surprise here."
      read="How to read it: +1 is a strongly hotter-than-trend print, −1 strongly cooler; the headline weights each series once by importance, like the index's data channel. The 10Y–2Y curve spread is left out."
      right={
        <Tabs value={bank} onValueChange={v => setBank(v as Bank)}>
          <TabsList className="h-7">
            <TabsTrigger value="FED" className="text-xs px-3 h-6">Fed</TabsTrigger>
            <TabsTrigger value="ECB" className="text-xs px-3 h-6">ECB</TabsTrigger>
          </TabsList>
        </Tabs>
      }
    >
      <div className="grid md:grid-cols-[minmax(0,14rem)_1fr] gap-4 items-center">
        <div>
          <p className="text-xs text-muted-foreground">Surprise, last 60 days</p>
          <p className={cn('text-2xl font-mono font-semibold', toneClass(s.index, 0.15))}>{signed(s.index)}</p>
          <p className="text-[11px] text-muted-foreground">{reading} · {s.prints.length} series</p>
        </div>
        <div className="h-28 min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={s.history} margin={{ top: 4, right: 4, left: -28, bottom: 0 }}>
              <XAxis dataKey="date" tickFormatter={month} tick={{ fontSize: 9 }} stroke="hsl(var(--muted-foreground))" interval={1} />
              <YAxis domain={[-1, 1]} tick={{ fontSize: 9 }} stroke="hsl(var(--muted-foreground))" />
              <ReferenceLine y={0} stroke="hsl(var(--muted-foreground))" />
              <Tooltip contentStyle={{ fontSize: 11, background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))' }}
                labelFormatter={d => `As of ${d}`} formatter={(v: number) => [signed(v), 'Surprise']} />
              <Bar dataKey="index" isAnimationActive={false}>
                {s.history.map(h => <Cell key={h.date} fill={(h.index ?? 0) >= 0 ? 'hsl(var(--signal-hawkish) / 0.7)' : 'hsl(var(--signal-dovish) / 0.7)'} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
      {s.prints.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-[11px]">
            <thead>
              <tr className="text-[9px] uppercase tracking-wider text-muted-foreground border-b border-border">
                <th className="text-left font-medium py-1">Series</th>
                <th className="text-left font-medium">Released</th>
                <th className="text-right font-medium">Print</th>
                <th className="text-right font-medium">Previous</th>
                <th className="text-right font-medium">z</th>
                <th className="text-right font-medium">Surprise</th>
              </tr>
            </thead>
            <tbody>
              {s.prints.map(p => (
                <tr key={p.metric} className="border-b border-border/50">
                  <td className="py-1">{p.metric}</td>
                  <td className="font-mono text-muted-foreground">{shortDate(p.date)}</td>
                  <td className="text-right font-mono">{num(p.value)}</td>
                  <td className="text-right font-mono text-muted-foreground">{num(p.expected)}</td>
                  <td className="text-right font-mono text-muted-foreground">{signed(p.z)}</td>
                  <td className={cn('text-right font-mono', toneClass(p.score, 0.15))}>{signed(p.score)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </EdgeCard>
  );
}
