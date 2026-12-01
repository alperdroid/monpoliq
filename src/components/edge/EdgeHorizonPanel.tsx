import { useState } from 'react';
import { Crosshair } from 'lucide-react';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { OddsBar } from '@/components/dashboard/BankOutlook';
import { addMonths, type BankEdge, type HorizonView, type Score } from '@/lib/edge-horizon';
import { EdgeCard, signed, toneClass } from './EdgeCard';

type Bank = 'FED' | 'ECB';
const bp = (x: number | null | undefined) => (x == null ? '—' : `${x > 0 ? '+' : ''}${Math.round(x)}bp`);
const monthYear = (d: string) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });

function Pair({ label, market, edge, digits, unit = '' }: { label: string; market: number | null; edge: number | null; digits: number; unit?: string }) {
  const better = market != null && edge != null && edge < market;
  return (
    <div className="flex justify-between gap-2">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-mono">
        {market == null ? '—' : market.toFixed(digits) + unit} → <span className={cn(better ? 'text-signal-dovish font-semibold' : edge != null && market != null && edge > market ? 'text-signal-hawkish' : '')}>{edge == null ? '—' : edge.toFixed(digits) + unit}</span>
      </span>
    </div>
  );
}

function RecordLine({ label, market, edge }: { label: string; market: Score; edge: Score }) {
  return (
    <div className="space-y-0.5">
      <p className="text-[10px] uppercase tracking-wider text-muted-foreground">{label} <span className="normal-case tracking-normal">({market.n} months)</span></p>
      <Pair label="Calls (Brier)" market={market.brier} edge={edge.brier} digits={3} />
      <Pair label="Size of the move (error)" market={market.rmseBp} edge={edge.rmseBp} digits={0} unit="bp" />
    </div>
  );
}

function HorizonCard({ v, asOf }: { v: HorizonView; asOf: string }) {
  const lean = v.edge && v.market ? v.edge.expectedBp - v.market.expectedBp : null;
  const r = v.record;
  return (
    <div className="rounded-md border border-border p-3 space-y-3 min-w-0">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-sm font-medium">Next {v.horizon} months</p>
        <span className="text-[10px] text-muted-foreground">to {monthYear(addMonths(asOf, v.horizon))} · net change of the policy rate</span>
      </div>
      {v.market && v.edge ? (
        <>
          <div>
            <div className="flex justify-between text-[11px] mb-0.5"><span className="text-muted-foreground">Market pricing</span><span className="font-mono">expected {bp(v.market.expectedBp)}</span></div>
            <OddsBar probs={v.market.probs} />
          </div>
          <div>
            <div className="flex justify-between text-[11px] mb-0.5"><span className="text-muted-foreground">Edge model · market + Board median</span><span className="font-mono">expected {bp(v.edge.expectedBp)}</span></div>
            <OddsBar probs={v.edge.probs} />
          </div>
          <p className={cn('text-xs rounded-md px-2.5 py-1.5 bg-surface', toneClass(lean, 5))}>
            Edge vs market: <span className="font-mono font-semibold">{bp(lean)}</span>
            {lean != null && Math.abs(lean) >= 5 ? (lean > 0 ? ' · expects more tightening than priced' : ' · expects more easing than priced') : ' · in line with the price'}
          </p>
        </>
      ) : <p className="text-xs text-muted-foreground">Not enough history to fit.</p>}
      <div className="space-y-2 text-[11px] border-t border-border pt-2">
        <p className="text-[11px] font-medium">Record, market → edge <span className="font-normal text-muted-foreground">(lower is better; each month predicted from earlier months only)</span></p>
        {r.periods.map(p => <RecordLine key={p.label} label={p.label} market={p.market} edge={p.edge} />)}
        <p className="text-muted-foreground">The edge call scored better in {r.edgeBetterMonths} of {r.market.n} months since {r.from ? monthYear(r.from) : '—'}.</p>
      </div>
    </div>
  );
}

export function EdgeHorizonPanel({ data, loading, unavailable }: { data: Record<Bank, BankEdge> | undefined; loading: boolean; unavailable: boolean }) {
  const [bank, setBank] = useState<Bank>('FED');
  const e = data?.[bank];
  return (
    <EdgeCard
      icon={Crosshair}
      title="1 · Edge over market pricing: next 3 and 6 months"
      what="What the curve prices for the policy path, against the same plus the Board's median tone (Fed Board of Governors, ECB Executive Board), counted only when rates are off the floor. The gap between the two is the edge: where the Board's words point beyond the price."
      read="Experimental. Chosen in Dec 2026 from about 25 candidates (words, data momentum, credit and stress indices, equities, oil, sentiment, curve shape). Against the market: Fed 3 months better in both 2019–22 and 2023–26, on calls and on the size of the move; Fed 6 months sizes moves better in both, its calls were worse after 2023; ECB better in 2023–26 at both horizons (before mid-2022 the ECB sat at the floor, where the signal is off). The best of many tries can be luck: the record, updated each month, is the test. Market benchmark, the same for both horizons: Fed 3- and 6-month bills and 1- and 2-year Treasuries; ECB AAA curve 3 months to 2 years and Euribor 6 months and 1 year; each against the policy rate, with recent rate actions."
      right={
        <Tabs value={bank} onValueChange={v => setBank(v as Bank)}>
          <TabsList className="h-7">
            <TabsTrigger value="FED" className="text-xs px-3 h-6">Fed</TabsTrigger>
            <TabsTrigger value="ECB" className="text-xs px-3 h-6">ECB</TabsTrigger>
          </TabsList>
        </Tabs>
      }
    >
      {loading ? <Skeleton className="h-64 w-full" /> : unavailable || !e ? (
        <p className="text-xs text-muted-foreground py-4 text-center">Market rates could not be loaded, so the edge cannot be measured right now.</p>
      ) : (
        <>
          <p className="text-xs">
            Board median tone <span className={cn('font-mono font-semibold', toneClass(e.board.value))}>{signed(e.board.value)}</span>
            {e.board.member && <span className="text-muted-foreground"> · median member {e.board.member}, {e.board.n} members with communications in the last 120 days</span>}
            {' · '}{e.board.offFloor ? <span>rates are off the floor: signal active</span> : <span className="text-muted-foreground">rates at the floor: signal off, the edge model equals the market</span>}
          </p>
          <div className="grid lg:grid-cols-2 gap-4">
            <HorizonCard v={e.views[3]} asOf={e.asOf} />
            <HorizonCard v={e.views[6]} asOf={e.asOf} />
          </div>
        </>
      )}
    </EdgeCard>
  );
}
