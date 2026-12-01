import { useState } from 'react';
import { Crosshair } from 'lucide-react';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { OddsBar } from '@/components/dashboard/BankOutlook';
import { addMonths, EDGE_MODEL, type BankEdge, type HorizonView, type Score } from '@/lib/edge-horizon';
import type { RecordedView } from '@/hooks/useEdgeHorizon';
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

const dayMonthYear = (d: string) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** The frozen model's month-end calls as stored, and how each scored once its horizon passed. */
function RecordedCalls({ bank, rec }: { bank: Bank; rec: RecordedView }) {
  const calls = rec.calls.filter(c => c.bank === bank).sort((a, b) => b.asOf.localeCompare(a.asOf));
  const outcomes = rec.outcomes.filter(o => o.bank === bank);
  const scored = outcomes.filter(o => o.outcome && o.scores.market && o.scores.board);
  const better = scored.filter(o => o.scores.board!.errorBp < o.scores.market!.errorBp).length;
  const worse = scored.filter(o => o.scores.board!.errorBp > o.scores.market!.errorBp).length;
  const nextDue = outcomes.filter(o => !o.outcome).map(o => o.due).sort()[0];
  const missing = rec.missing.filter(m => m.bank === bank);
  const outcomeOf = (asOf: string, H: 3 | 6) => outcomes.find(o => o.asOf === asOf && o.horizon === H);
  return (
    <div className="space-y-2 text-[11px] border-t border-border pt-3">
      <p className="text-xs font-medium">
        Recorded calls: the live test{' '}
        <span className="font-normal text-muted-foreground">
          ({EDGE_MODEL.version}, frozen {dayMonthYear(EDGE_MODEL.frozenOn)}; each month end is stored once, from data up to that day, and never recomputed)
        </span>
      </p>
      <p className="text-muted-foreground">
        {scored.length
          ? <>Judged so far: {scored.length} call{scored.length === 1 ? '' : 's'}; the edge model was closer than the market in {better}, further in {worse}.</>
          : <>No result yet{nextDue ? <>: the first is judged on {dayMonthYear(nextDue)}</> : null}. Until a year or so of calls is in, the record above (fitted on the past) is all there is.</>}
      </p>
      {calls.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-[11px]">
            <thead className="text-muted-foreground">
              <tr className="text-left">
                <th className="font-normal py-1 pr-2">Month end</th><th className="font-normal pr-2">Horizon</th>
                <th className="font-normal pr-2 text-right">Market</th><th className="font-normal pr-2 text-right">Edge</th>
                <th className="font-normal pr-2 text-right" title="The voters' median in place of the Board's: recorded alongside as a second try">Voters</th>
                <th className="font-normal text-right">Outcome</th>
              </tr>
            </thead>
            <tbody className="font-mono">
              {calls.slice(0, 12).flatMap(c => ([3, 6] as const).map(H => {
                const o = outcomeOf(c.asOf, H);
                const k = c.calls?.[H];
                const late = c.recordedAt && (new Date(c.recordedAt).getTime() - new Date(c.asOf + 'T23:59:59Z').getTime()) > 7 * 86400000;
                return (
                  <tr key={`${c.asOf}-${H}`} className="border-t border-border/50">
                    <td className="py-1 pr-2 font-sans">{H === 3 ? <>{monthYear(c.asOf)}{late && <span className="text-muted-foreground" title={`Stored ${c.recordedAt!.slice(0, 10)}`}> · stored late</span>}</> : ''}</td>
                    <td className="pr-2 font-sans whitespace-nowrap">{H} mo</td>
                    <td className="pr-2 text-right">{bp(k?.market?.expectedBp)}</td>
                    <td className="pr-2 text-right">{bp(k?.board?.expectedBp)}</td>
                    <td className="pr-2 text-right text-muted-foreground">{bp(k?.voters?.expectedBp)}</td>
                    <td className="text-right font-sans">
                      {o?.outcome
                        ? <>{bp(o.changeBp)} · {o.scores.board && o.scores.market
                            ? (o.scores.board.errorBp < o.scores.market.errorBp ? 'edge closer' : o.scores.board.errorBp > o.scores.market.errorBp ? 'market closer' : 'tie')
                            : '—'}</>
                        : <span className="text-muted-foreground">due {monthYear(o?.due ?? addMonths(c.asOf, H))}</span>}
                    </td>
                  </tr>
                );
              }))}
            </tbody>
          </table>
        </div>
      )}
      {missing.length > 0 && (
        <p className="text-muted-foreground">
          Not stored yet: {missing.map(m => monthYear(m.asOf)).join(', ')}
          {rec.waiting ? <> (waiting: {rec.waiting})</> : <> (stored when an admin opens this page)</>}.
        </p>
      )}
      {rec.error && <p className="text-destructive">Recording failed: {rec.error}</p>}
    </div>
  );
}

export function EdgeHorizonPanel({ data, loading, unavailable, recorded, title = '1 · Edge over market pricing: next 3 and 6 months' }: {
  data: Record<Bank, BankEdge> | undefined; loading: boolean; unavailable: boolean; recorded?: RecordedView; title?: string;
}) {
  const [bank, setBank] = useState<Bank>('FED');
  const e = data?.[bank];
  return (
    <EdgeCard
      icon={Crosshair}
      title={title}
      what="What the curve prices for the policy path, against the same plus the Board's median tone (Fed Board of Governors, ECB Executive Board), counted only when rates are off the floor. The gap between the two is the edge: where the Board's words point beyond the price."
      read="Experimental. Chosen in Dec 2026 from about 25 candidates (words, data momentum, credit and stress indices, equities, oil, sentiment, curve shape). Against the market: Fed 3 months better in both 2019–22 and 2023–26, on calls and on the size of the move; Fed 6 months sizes moves better in both, its calls were worse after 2023; ECB better in 2023–26 at both horizons (before mid-2022 the ECB sat at the floor, where the signal is off). The best of many tries can be luck, so the model is frozen (edge-v1) and every month-end call is stored once: the recorded calls below are the real test. Market benchmark, the same for both horizons: Fed 3- and 6-month bills and 1- and 2-year Treasuries; ECB AAA curve 3 months to 2 years and Euribor 6 months and 1 year; each against the policy rate, with recent rate actions. Treasuries net of the term premium (New York Fed ACM, Fed Board Kim–Wright) were tried as the benchmark and made the market's own forecast worse, so the plain curve stays."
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
          {recorded && <RecordedCalls bank={bank} rec={recorded} />}
        </>
      )}
    </EdgeCard>
  );
}
