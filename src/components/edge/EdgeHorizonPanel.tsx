import { useState } from 'react';
import { Crosshair } from 'lucide-react';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { OddsBar } from '@/components/dashboard/BankOutlook';
import { addMonths, EDGE_MODEL, type HorizonView, type Score } from '@/lib/edge-horizon';
import { EDGE_V2, type V2View } from '@/lib/edge-v2';
import { EDGE_V3 } from '@/lib/edge-v3';
import type { EdgeData, RecordedView } from '@/hooks/useEdgeHorizon';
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

function HorizonCard({ v, m, asOf }: { v: HorizonView; m: V2View; asOf: string }) {
  const lean = m.call && v.market ? m.call.expectedBp - v.market.expectedBp : null;
  const r = m.record;
  return (
    <div className="rounded-md border border-border p-3 space-y-3 min-w-0">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-sm font-medium">Next {v.horizon} months</p>
        <span className="text-[10px] text-muted-foreground">to {monthYear(addMonths(asOf, v.horizon))} · net change of the policy rate</span>
      </div>
      {v.market && m.call ? (
        <>
          <div>
            <div className="flex justify-between text-[11px] mb-0.5"><span className="text-muted-foreground">Market pricing</span><span className="font-mono">expected {bp(v.market.expectedBp)}</span></div>
            <OddsBar probs={v.market.probs} />
          </div>
          <div>
            <div className="flex justify-between text-[11px] mb-0.5"><span className="text-muted-foreground">Our model ({EDGE_V3.version})</span><span className="font-mono">expected {bp(m.call.expectedBp)}</span></div>
            <OddsBar probs={m.call.probs} />
          </div>
          <p className={cn('text-xs rounded-md px-2.5 py-1.5 bg-surface', toneClass(lean, 5))}>
            Model vs market: <span className="font-mono font-semibold">{bp(lean)}</span>
            {lean != null && Math.abs(lean) >= 5 ? (lean > 0 ? ' · expects more tightening than priced' : ' · expects more easing than priced') : ' · in line with the price'}
          </p>
        </>
      ) : <p className="text-xs text-muted-foreground">Not enough history to fit.</p>}
      <div className="space-y-2 text-[11px] border-t border-border pt-2">
        <p className="text-[11px] font-medium">Record, market → model <span className="font-normal text-muted-foreground">(lower is better; each month predicted from earlier months only)</span></p>
        {r.periods.map(p => <RecordLine key={p.label} label={p.label} market={p.market} edge={p.model} />)}
        <p className="text-muted-foreground">The model&rsquo;s call scored better in {r.modelBetterMonths} of {r.market.n} months since {r.from ? monthYear(r.from) : '—'}.</p>
      </div>
    </div>
  );
}

const dayMonthYear = (d: string) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** The versions' month-end calls as stored (v3 shown, v2 and v1 beside it), and how each scored once its horizon passed. */
function RecordedCalls({ bank, rec }: { bank: Bank; rec: RecordedView }) {
  const mine = (cs: RecordedView['calls']) => cs.filter(c => c.bank === bank);
  const v1 = mine(rec.calls), v2 = mine(rec.v2.calls), v3 = mine(rec.v3.calls);
  const months = [...new Set([...v1, ...v2, ...v3].map(c => c.asOf))].sort((a, b) => b.localeCompare(a));
  type Out = RecordedView['outcomes'][number];
  const tally = (outcomes: Out[], key: 'board' | 'model') => {
    const scored = outcomes.filter(o => o.bank === bank && o.outcome && o.scores.market && o.scores[key]);
    return { n: scored.length,
      better: scored.filter(o => o.scores[key]!.errorBp < o.scores.market!.errorBp).length,
      worse: scored.filter(o => o.scores[key]!.errorBp > o.scores.market!.errorBp).length };
  };
  const t3 = tally(rec.v3.outcomes, 'model'), t2 = tally(rec.v2.outcomes, 'model'), t1 = tally(rec.outcomes, 'board');
  const all = [...rec.v3.outcomes, ...rec.v2.outcomes, ...rec.outcomes].filter(o => o.bank === bank);
  const nextDue = all.filter(o => !o.outcome).map(o => o.due).sort()[0];
  const missing = rec.missing.filter(m => m.bank === bank);
  const callOf = (list: typeof v1, asOf: string) => list.find(c => c.asOf === asOf);
  const find = (outs: Out[], asOf: string, H: 3 | 6) => outs.find(o => o.bank === bank && o.asOf === asOf && o.horizon === H);
  /** The closest of market, v3, v2 and v1 for one month end and horizon (each version's own record). */
  const closest = (asOf: string, H: 3 | 6) => {
    const o3 = find(rec.v3.outcomes, asOf, H), o2 = find(rec.v2.outcomes, asOf, H), o1 = find(rec.outcomes, asOf, H);
    const o = o3 ?? o2 ?? o1;
    if (!o?.outcome) return { o, text: null as string | null };
    const c = [
      { k: 'market', e: o.scores.market?.errorBp }, { k: 'model', e: o3?.scores.model?.errorBp },
      { k: 'v2', e: o2?.scores.model?.errorBp }, { k: 'v1', e: o1?.scores.board?.errorBp },
    ].filter((x): x is { k: string; e: number } => x.e != null).sort((a, b) => a.e - b.e);
    if (!c.length) return { o, text: '—' };
    const best = c.filter(x => x.e === c[0].e).map(x => x.k);
    return { o, text: best.length === c.length ? 'tie' : `${best.join(' & ')} closest` };
  };
  return (
    <div className="space-y-2 text-[11px] border-t border-border pt-3">
      <p className="text-xs font-medium">
        Recorded calls: the live test{' '}
        <span className="font-normal text-muted-foreground">
          ({EDGE_V3.version}, the model shown, chosen {dayMonthYear(EDGE_V3.chosenOn)}; {EDGE_V2.version} and {EDGE_MODEL.version} kept beside it.
          Each month end is stored once, from data up to that day, and never recomputed)
        </span>
      </p>
      <p className="text-muted-foreground">
        {t3.n || t2.n || t1.n
          ? <>Judged so far, closer than the market / further: {EDGE_V3.version} {t3.better}/{t3.worse} of {t3.n}; {EDGE_V2.version} {t2.better}/{t2.worse} of {t2.n}; {EDGE_MODEL.version} {t1.better}/{t1.worse} of {t1.n}.</>
          : <>No result yet{nextDue ? <>: the first is judged on {dayMonthYear(nextDue)}</> : null}. Until a year or so of calls is in, the record above (fitted on the past) is all there is.</>}
      </p>
      {months.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-[11px]">
            <thead className="text-muted-foreground">
              <tr className="text-left">
                <th className="font-normal py-1 pr-2">Month end</th><th className="font-normal pr-2">Horizon</th>
                <th className="font-normal pr-2 text-right">Market</th>
                <th className="font-normal pr-2 text-right">Model</th>
                <th className="font-normal pr-2 text-right" title="edge-v2: v3's fits with the Board's tone from every communication">v2</th>
                <th className="font-normal pr-2 text-right" title="The frozen edge-v1: market + Board median">v1</th>
                <th className="font-normal pr-2 text-right" title="edge-v1 with the voters' median in place of the Board's: recorded as a second try">Voters</th>
                <th className="font-normal text-right">Outcome</th>
              </tr>
            </thead>
            <tbody className="font-mono">
              {months.slice(0, 12).flatMap(asOf => ([3, 6] as const).map(H => {
                const a = callOf(v1, asOf), b = callOf(v2, asOf), c = callOf(v3, asOf);
                const stored = c?.recordedAt ?? b?.recordedAt ?? a?.recordedAt;
                const late = stored && (new Date(stored).getTime() - new Date(asOf + 'T23:59:59Z').getTime()) > 7 * 86400000;
                const { o, text } = closest(asOf, H);
                return (
                  <tr key={`${asOf}-${H}`} className="border-t border-border/50">
                    <td className="py-1 pr-2 font-sans">{H === 3 ? <>{monthYear(asOf)}{late && <span className="text-muted-foreground" title={`Stored ${stored!.slice(0, 10)}`}> · stored late</span>}</> : ''}</td>
                    <td className="pr-2 font-sans whitespace-nowrap">{H} mo</td>
                    <td className="pr-2 text-right">{bp((c ?? b ?? a)?.calls?.[H]?.market?.expectedBp)}</td>
                    <td className="pr-2 text-right font-semibold">{bp(c?.calls?.[H]?.model?.expectedBp)}</td>
                    <td className="pr-2 text-right text-muted-foreground">{bp(b?.calls?.[H]?.model?.expectedBp)}</td>
                    <td className="pr-2 text-right text-muted-foreground">{bp(a?.calls?.[H]?.board?.expectedBp)}</td>
                    <td className="pr-2 text-right text-muted-foreground">{bp(a?.calls?.[H]?.voters?.expectedBp)}</td>
                    <td className="text-right font-sans whitespace-nowrap">
                      {o?.outcome
                        ? <>{bp(o.changeBp)} · {text}</>
                        : <span className="text-muted-foreground">due {monthYear(o?.due ?? addMonths(asOf, H))}</span>}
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
  data: EdgeData | undefined; loading: boolean; unavailable: boolean; recorded?: RecordedView; title?: string;
}) {
  const [bank, setBank] = useState<Bank>('FED');
  const e = data?.v1[bank], m = data?.v3[bank], board = data?.board3[bank];
  return (
    <EdgeCard
      icon={Crosshair}
      title={title}
      what="What the curve prices for the policy path (market pricing), against our model: the curve with the Board's median tone (Fed Board of Governors, ECB Executive Board; monetary-policy communications only, counted only off the floor), fitted for each bank and horizon in the way that predicted best. The gap between the two is where we expect more or less than is priced."
      read="Experimental. Our model (edge-v3, Dec 2026) keeps edge-v2's fits, the best of every variant tested, chosen per bank and horizon for the odds and for the size of the move: Fed 3 months is edge-v1's; Fed 6 months and the ECB use one ordered fit (cut < hold < hike), learned from both banks' histories, which is what lets the ECB model know what priced hikes look like; Fed 6 months sizes the move from the 6-month rate alone. v3 reads the Board's tone from monetary-policy communications only: structural and financial-stability speeches are left out. Walk-forward 2019–26 against the market: Fed 3 months 0.334 vs 0.388 Brier, 31 vs 37bp; Fed 6 months 0.622 vs 0.679, 71 vs 82bp (calls worse after 2023); ECB 3 months 0.180 vs 0.350, 20 vs 32bp; ECB 6 months 0.345 vs 0.644, 39 vs 64bp. It was picked from many variants on this same history, so some of that is luck: every month-end call is stored once, and the recorded calls below are the real test, with edge-v2 and the frozen edge-v1 kept beside it. Market benchmark: Fed 3- and 6-month bills and 1- and 2-year Treasuries; ECB AAA curve 3 months to 2 years and Euribor 6 months and 1 year; each against the policy rate, with recent rate actions."
      right={
        <Tabs value={bank} onValueChange={v => setBank(v as Bank)}>
          <TabsList className="h-7">
            <TabsTrigger value="FED" className="text-xs px-3 h-6">Fed</TabsTrigger>
            <TabsTrigger value="ECB" className="text-xs px-3 h-6">ECB</TabsTrigger>
          </TabsList>
        </Tabs>
      }
    >
      {loading ? <Skeleton className="h-64 w-full" /> : unavailable || !e || !m || !board ? (
        <p className="text-xs text-muted-foreground py-4 text-center">Market rates could not be loaded, so the edge cannot be measured right now.</p>
      ) : (
        <>
          <p className="text-xs">
            Board median tone <span className={cn('font-mono font-semibold', toneClass(board.value))}>{signed(board.value)}</span>
            {board.member && <span className="text-muted-foreground"> · median member {board.member}, {board.n} members with monetary-policy communications in the last 120 days</span>}
            {' · '}{e.board.offFloor ? <span>rates are off the floor: Board tone counts</span> : <span className="text-muted-foreground">rates at the floor: Board tone is off</span>}
          </p>
          <div className="grid lg:grid-cols-2 gap-4">
            <HorizonCard v={e.views[3]} m={m[3]} asOf={e.asOf} />
            <HorizonCard v={e.views[6]} m={m[6]} asOf={e.asOf} />
          </div>
          {recorded && <RecordedCalls bank={bank} rec={recorded} />}
        </>
      )}
    </EdgeCard>
  );
}
