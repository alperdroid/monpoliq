import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { LineChart, Line, XAxis, YAxis, ResponsiveContainer, Tooltip, CartesianGrid, ReferenceLine } from 'recharts';
import { Scale, BookOpen, ChevronDown, ChevronUp } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Skeleton } from '@/components/ui/skeleton';
import { fetchTaylorRules, type RuleId, type TaylorResult } from '@/lib/api/taylor-rules';

// Taylor rule corner: what the standard published rules prescribe from published inflation, r* and output gap
// (supabase/functions/_shared/taylor-rules.ts). Textbook rules, not the bank's own behaviour (the Empirical Policy
// Corner above estimates that) and not a forecast: the record below shows how they lined up with what was done.

const pct = (x: number | null | undefined, d = 2) => (x == null ? '—' : `${x.toFixed(d)}%`);
const bp = (x: number | null | undefined) => (x == null ? '—' : `${x > 0 ? '+' : ''}${x}bp`);
const monthYear = (m: string) => new Date(m + '-01T00:00:00Z').toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
const signCls = (g: number | null) => (g == null || Math.abs(g) < 15 ? 'text-signal-neutral' : g > 0 ? 'text-signal-hawkish' : 'text-signal-dovish');

const LINES: { id: RuleId; label: string; color: string; dash: string; on: boolean }[] = [
  { id: 'taylor', label: 'Taylor rule', color: 'hsl(var(--chart-4))', dash: '5 3', on: true },
  { id: 'balanced', label: 'Balanced approach', color: 'hsl(var(--chart-5))', dash: '4 2', on: true },
  { id: 'first_difference', label: 'First difference', color: 'hsl(var(--chart-2))', dash: '2 2', on: true },
  { id: 'taylor_fixed', label: 'Taylor, r* = 2%', color: 'hsl(var(--muted-foreground))', dash: '1 3', on: false },
];

function Reading({ r }: { r: TaylorResult }) {
  const main = r.rules.filter(x => x.id !== 'taylor_fixed' && x.prescription != null);
  const lo = Math.min(...main.map(x => x.prescription!)), hi = Math.max(...main.map(x => x.prescription!));
  const gLo = Math.min(...main.map(x => x.gap_bp!)), gHi = Math.max(...main.map(x => x.gap_bp!));
  const fixed = r.rules.find(x => x.id === 'taylor_fixed'), taylor = r.rules.find(x => x.id === 'taylor');
  const side = gLo > 15 ? `all above the policy rate, by ${gLo}–${gHi}bp` : gHi < -15 ? `all below the policy rate, by ${-gHi}–${-gLo}bp`
    : `on both sides of the policy rate (${bp(gLo)} to ${bp(gHi)})`;
  const rstarMoves = fixed?.prescription != null && taylor?.prescription != null ? Math.round((fixed.prescription - taylor.prescription) * 100) : null;
  const est = r.rstar_estimates ?? [];
  const lo_r = Math.min(...est.map(e => e.value)), hi_r = Math.max(...est.map(e => e.value));
  return (
    <p className="text-xs">
      The three rules put the rate at {pct(lo)}–{pct(hi)}, {side}. They differ by {r.spread_bp}bp among themselves
      {rstarMoves != null && <>; with Taylor&rsquo;s original neutral rate of 2% in place of today&rsquo;s estimate the Taylor rule would say {pct(fixed!.prescription)}, {Math.abs(rstarMoves)}bp {rstarMoves > 0 ? 'higher' : 'lower'}</>}.
      {est.length > 1 && taylor?.prescription_range && <> Across the {est.length} published estimates of r* ({pct(lo_r)}–{pct(hi_r)}) the Taylor rule says {pct(taylor.prescription_range[0])}–{pct(taylor.prescription_range[1])}.</>}
      {' '}No single rule is &ldquo;the&rdquo; Taylor rule, and the neutral rate is the least certain input.
    </p>
  );
}

function BankView({ r }: { r: TaylorResult }) {
  const [shown, setShown] = useState<Record<RuleId, boolean>>(Object.fromEntries(LINES.map(l => [l.id, l.on])) as Record<RuleId, boolean>);
  const record = r.rules.filter(x => x.prescription != null || x.fit.n);
  const marketBetter = r.rules.filter(x => x.id !== 'taylor_fixed').every(x => x.direction.market_right > x.direction.right);
  const [published, setPublished] = useState(false);
  // as published: the real-time view starts in 2016, so the chart starts a year before
  const shownSeries = useMemo(() => (published ? r.series.filter(s => s.month >= '2015-01') : r.series), [published, r.series]);
  const ticks = useMemo(() => shownSeries.filter(s => s.month.endsWith('-01') && (published || +s.month.slice(0, 4) % 2 === 0)).map(s => s.month), [shownSeries, published]);
  const key = (id: RuleId) => (published ? `${id}_rt` : id);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
        <div className="rounded-lg bg-muted/30 p-2">
          <p className="text-[10px] text-muted-foreground">Policy rate</p>
          <p className="font-mono text-base font-semibold">{pct(r.actual_rate)}</p>
          <p className="text-[9px] text-muted-foreground">{monthYear(r.as_of)}{r.at_floor ? ' · lower bound' : ''}</p>
        </div>
        <div className="rounded-lg bg-muted/30 p-2">
          <p className="text-[10px] text-muted-foreground">Inflation (π)</p>
          <p className="font-mono text-base font-semibold">{pct(r.inputs.inflation)}</p>
          <p className="text-[9px] text-muted-foreground">{r.bank === 'FED' ? 'core PCE' : 'HICP'}, {monthYear(r.inputs.inflation_month)}</p>
        </div>
        <div className="rounded-lg bg-muted/30 p-2">
          <p className="text-[10px] text-muted-foreground">Neutral real rate (r*)</p>
          <p className="font-mono text-base font-semibold">{pct(r.inputs.rstar)}</p>
          <p className="text-[9px] text-muted-foreground">
            HLW, {r.inputs.hlw_quarter}
            {(r.rstar_estimates?.length ?? 0) > 1
              ? ` · ${Math.min(...r.rstar_estimates.map(e => e.value)).toFixed(2)}–${Math.max(...r.rstar_estimates.map(e => e.value)).toFixed(2)}% across ${r.rstar_estimates.length} estimates`
              : ' · the only regular estimate'}
          </p>
        </div>
        <div className="rounded-lg bg-muted/30 p-2">
          <p className="text-[10px] text-muted-foreground">Output gap</p>
          <p className="font-mono text-base font-semibold">{pct(r.inputs.output_gap)}</p>
          <p className="text-[9px] text-muted-foreground">HLW, {r.inputs.hlw_quarter}</p>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-[11px]">
          <thead>
            <tr className="text-[10px] text-muted-foreground border-b border-border">
              <th className="text-left font-medium py-1.5 pr-2">Rule</th>
              <th className="text-left font-medium py-1.5 pr-2 hidden sm:table-cell">Rate =</th>
              <th className="text-right font-medium py-1.5 pr-2">Prescribes</th>
              <th className="text-right font-medium py-1.5">vs policy rate</th>
            </tr>
          </thead>
          <tbody>
            {r.rules.map(x => (
              <tr key={x.id} className={cn('border-b border-border/50', x.id === 'taylor_fixed' && 'text-muted-foreground')}>
                <td className="py-1.5 pr-2">
                  <span className={cn(x.id !== 'taylor_fixed' && 'font-medium')}>{x.name}</span>
                  <span className="block text-[9px] text-muted-foreground">{x.source}</span>
                </td>
                <td className="py-1.5 pr-2 font-mono text-[10px] text-muted-foreground hidden sm:table-cell">{x.formula}</td>
                <td className="py-1.5 pr-2 text-right font-mono">
                  {pct(x.prescription)}
                  {x.prescription_range && <span className="block text-[9px] text-muted-foreground whitespace-nowrap">{x.prescription_range[0].toFixed(2)}–{x.prescription_range[1].toFixed(2)} by r*</span>}
                </td>
                <td className={cn('py-1.5 text-right font-mono', x.id === 'taylor_fixed' ? 'text-muted-foreground' : signCls(x.gap_bp))}>{bp(x.gap_bp)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Reading r={r} />

      <div className="space-y-2">
        {r.realtime && (
          <div className="flex items-center gap-2 text-[10px]">
            <span className="text-muted-foreground">r* and output gap:</span>
            <div className="flex rounded-md border border-border overflow-hidden">
              {[false, true].map(p => (
                <button key={String(p)} onClick={() => setPublished(p)} aria-pressed={published === p}
                  className={cn('px-2 py-0.5', published === p ? 'bg-muted text-foreground' : 'text-muted-foreground hover:bg-muted/40')}>
                  {p ? 'as published then' : 'today’s estimates'}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px]">
          <span className="flex items-center gap-1.5"><span className="w-4 h-0.5 bg-primary rounded" /><span className="text-muted-foreground">{r.bank === 'FED' ? 'Fed funds' : 'Overnight rate'}</span></span>
          {LINES.map(l => (
            <button key={l.id} onClick={() => setShown(s => ({ ...s, [l.id]: !s[l.id] }))}
              className={cn('flex items-center gap-1.5 rounded px-1 py-0.5 hover:bg-muted/40', !shown[l.id] && 'opacity-40')} aria-pressed={shown[l.id]}>
              <span className="w-4" style={{ borderTop: `2px dashed ${l.color}` }} />
              <span className="text-muted-foreground">{l.label}</span>
            </button>
          ))}
        </div>
        <ResponsiveContainer width="100%" height={240}>
          <LineChart data={shownSeries} margin={{ top: 4, right: 8, bottom: 0, left: -18 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.5} />
            <XAxis dataKey="month" ticks={ticks} tick={{ fontSize: 9 }} stroke="hsl(var(--muted-foreground))" tickFormatter={(v: string) => v.slice(0, 4)} />
            <YAxis tick={{ fontSize: 9 }} stroke="hsl(var(--muted-foreground))" tickFormatter={(v: number) => `${v}%`} />
            <ReferenceLine y={0} stroke="hsl(var(--muted-foreground))" strokeOpacity={0.5} />
            <Tooltip
              contentStyle={{ backgroundColor: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: '6px', fontSize: '10px' }}
              labelFormatter={(m: string) => monthYear(m)}
              formatter={(value: number, name: string) => [`${value.toFixed(2)}%`, name === 'actual' ? (r.bank === 'FED' ? 'Fed funds' : 'Overnight rate') : LINES.find(l => key(l.id) === name)?.label ?? name]}
            />
            <Line type="monotone" dataKey="actual" stroke="hsl(var(--primary))" strokeWidth={2} dot={false} isAnimationActive={false} />
            {LINES.filter(l => shown[l.id]).map(l => (
              <Line key={l.id} type="monotone" dataKey={key(l.id)} stroke={l.color} strokeWidth={1.5} strokeDasharray={l.dash} dot={false} connectNulls={!published} isAnimationActive={false} />
            ))}
          </LineChart>
        </ResponsiveContainer>
        <p className="text-[10px] text-muted-foreground">
          {published && r.realtime
            ? <>From {monthYear(r.realtime.from)}, r* and the output gap as the New York Fed published them at the time ({r.realtime.vintages} quarterly
              releases, each used from about two quarters after its last data point). None from mid-2021 to March 2023, when it suspended its
              estimates; its 2020 estimates put the output gap, and the rules, far below zero.</>
            : <>Monthly since 2000, each month with what was published by its end, but with today&rsquo;s estimates of r* and the output gap for
              past quarters. In 2021–23 the level rules called for rates far above anything set, and from 2009 to 2015 (ECB to 2022) for rates
              below zero.</>}
        </p>
      </div>

      <div className="border-t border-border pt-2 space-y-1.5">
        <p className="text-[11px] font-medium">Record <span className="font-normal text-muted-foreground">(months off the lower bound since {record[0]?.fit.from ? monthYear(record[0].fit.from) : '2000'})</span></p>
        <div className="overflow-x-auto">
          <table className="w-full text-[11px]">
            <thead>
              <tr className="text-[10px] text-muted-foreground border-b border-border">
                <th className="text-left font-medium py-1 pr-2">Rule</th>
                <th className="text-right font-medium py-1 pr-2">Average distance</th>
                <th className="text-right font-medium py-1 pr-2">Typical distance</th>
                <th className="text-right font-medium py-1">6-month direction</th>
              </tr>
            </thead>
            <tbody>
              {record.map(x => (
                <tr key={x.id} className={cn('border-b border-border/50', x.id === 'taylor_fixed' && 'text-muted-foreground')}>
                  <td className="py-1 pr-2">{x.name}</td>
                  <td className="py-1 pr-2 text-right font-mono whitespace-nowrap">{x.fit.mean_gap > 0 ? '+' : ''}{x.fit.mean_gap.toFixed(2)}pp</td>
                  <td className="py-1 pr-2 text-right font-mono whitespace-nowrap">{x.fit.rmse.toFixed(2)}pp</td>
                  <td className="py-1 text-right font-mono whitespace-nowrap">{x.direction.right} of {x.direction.moves}</td>
                </tr>
              ))}
              <tr className="text-muted-foreground">
                <td className="py-1 pr-2">Market pricing ({r.labels.market} minus the rate)</td>
                <td className="py-1 pr-2 text-right">—</td>
                <td className="py-1 pr-2 text-right">—</td>
                <td className="py-1 text-right font-mono whitespace-nowrap">{record[0]?.direction.market_right ?? '—'} of {record[0]?.direction.moves ?? '—'}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="text-[10px] text-muted-foreground">
          Distance: rule minus the rate actually set (average, and root mean square). The first-difference rule starts from the rate three months
          earlier, so it stays close by construction. Direction: for each move of 25bp or more over the next six months, whether the rule was on
          that side of the rate{record[0]?.direction.from && record[0].direction.from !== record[0].fit.from ? ` (from ${monthYear(record[0].direction.from)}, when the market rate starts)` : ''}.
        </p>
        <p className={cn('text-[11px]', marketBetter ? 'text-foreground' : 'text-muted-foreground')}>
          {marketBetter
            ? 'Market pricing called the direction better than every rule: read the rules as a yardstick for where policy stands, not a forecast.'
            : 'At least one rule called the direction as well as market pricing; still a yardstick rather than a forecast.'}
        </p>
      </div>
      {r.realtime && <RealtimeRecord r={r} />}
    </div>
  );
}

/** Hindsight against real time: the same months from 2016, with today's estimates and with those published then. */
function RealtimeRecord({ r }: { r: TaylorResult }) {
  const rows = r.rules.filter(x => x.realtime && x.realtime.published.fit.n);
  if (!rows.length) return null;
  const moves = rows[0].realtime!.published.direction.moves, market = rows[0].realtime!.published.direction.market_right;
  const from = rows[0].realtime!.published.fit.from;
  const best = Math.max(...rows.filter(x => x.id !== 'taylor_fixed').map(x => x.realtime!.published.direction.right));
  return (
    <div className="border-t border-border pt-2 space-y-1.5">
      <p className="text-[11px] font-medium">
        As it looked at the time <span className="font-normal text-muted-foreground">(months off the lower bound from {from ? monthYear(from) : '2016'} with a New York Fed release)</span>
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-[11px]">
          <thead>
            <tr className="text-[10px] text-muted-foreground border-b border-border">
              <th className="text-left font-medium py-1 pr-2">Rule</th>
              <th className="text-right font-medium py-1 pr-2">Average distance<span className="block font-normal">today&rsquo;s → as published</span></th>
              <th className="text-right font-medium py-1">6-month direction<span className="block font-normal">today&rsquo;s → as published</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map(x => {
              const t = x.realtime!.today, p = x.realtime!.published;
              const sgn = (v: number) => `${v > 0 ? '+' : ''}${v.toFixed(2)}`;
              return (
                <tr key={x.id} className={cn('border-b border-border/50', x.id === 'taylor_fixed' && 'text-muted-foreground')}>
                  <td className="py-1 pr-2">{x.name}</td>
                  <td className="py-1 pr-2 text-right font-mono whitespace-nowrap">{sgn(t.fit.mean_gap)} → {sgn(p.fit.mean_gap)}pp</td>
                  <td className="py-1 text-right font-mono whitespace-nowrap">{t.direction.right} → {p.direction.right} of {p.direction.moves}</td>
                </tr>
              );
            })}
            <tr className="text-muted-foreground">
              <td className="py-1 pr-2">Market pricing</td>
              <td className="py-1 pr-2 text-right">—</td>
              <td className="py-1 text-right font-mono whitespace-nowrap">{market} of {moves}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="text-[10px] text-muted-foreground">
        The same months both ways: the difference is hindsight in the estimates of r* and the output gap (Orphanides 2001).
        {moves < 40 && ` Only ${moves} moves: too few to rank the rules against the market.`}
        {best >= market ? ' On these months at least one rule, as published, called the direction as well as market pricing.' : ' Market pricing still called the direction better.'}
      </p>
    </div>
  );
}

const REFERENCES = [
  { cite: 'Taylor, J. B. (1993). Discretion versus policy rules in practice. Carnegie-Rochester Conference Series on Public Policy, 39, 195–214.',
    use: 'The Taylor rule: 1.5 on inflation (π plus half the gap to target), 0.5 on the output gap; r* = 2% in the original.' },
  { cite: 'Yellen, J. L. (2012). Perspectives on monetary policy. Speech at the Boston Economic Club, 6 June.',
    use: 'The balanced-approach rule: the same, with twice the weight on the output gap.' },
  { cite: 'Orphanides, A. (2003). Historical monetary policy analysis and the Taylor rule. Journal of Monetary Economics, 50(5), 983–1022.',
    use: 'The first-difference rule: moves the rate from where it is, so it needs no neutral rate or level of the output gap.' },
  { cite: 'Orphanides, A. (2001). Monetary policy rules based on real-time data. American Economic Review, 91(4), 964–985.',
    use: 'Why the history is read with care: estimates of the gap made at the time differed from today’s.' },
  { cite: 'Holston, K., Laubach, T., & Williams, J. C. (2023). Measuring the natural rate of interest after COVID-19. Federal Reserve Bank of New York Staff Reports, 1063 (estimates updated quarterly).',
    use: 'r* and the output gap for the US and the euro area (one-sided estimates, the same model for both), and the real-time releases since 2015Q4.' },
  { cite: 'Laubach, T., & Williams, J. C. (2003). Measuring the natural rate of interest. Review of Economics and Statistics, 85(4), 1063–1070 (estimates updated quarterly by the New York Fed).',
    use: 'A second published r* for the US, in the range shown for the Fed.' },
];

function Methodology({ r_est }: { r_est: TaylorResult['rstar_estimates'] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-xl border bg-card p-3 space-y-2">
      <button onClick={() => setOpen(!open)} className="flex items-center gap-2 w-full text-left">
        <BookOpen className="w-3.5 h-3.5 text-primary" />
        <span className="text-[10px] uppercase tracking-widest text-muted-foreground font-medium flex-1">Method, inputs and references</span>
        {open ? <ChevronUp className="w-3.5 h-3.5 text-muted-foreground" /> : <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />}
      </button>
      {open && (
        <div className="space-y-2 text-[11px] text-muted-foreground">
          <p>
            Inflation: core PCE for the Fed, headline HICP for the ECB (each bank&rsquo;s target measure), year on year, one month late as
            published. The neutral real rate r* and the output gap: the Holston–Laubach–Williams estimates the New York Fed publishes each
            quarter, taken one quarter late, the latest carried forward. The rate compared is the overnight rate the rules prescribe: the
            effective fed funds rate, and for the ECB EONIA, then €STR from October 2019 (monthly averages). Target 2% for both.
          </p>
          <p>
            Cautions. r* is estimated with wide uncertainty and moves the level rules one for one: the row with Taylor&rsquo;s original 2% shows
            how much. The history uses today&rsquo;s estimates of r* and the gap unless &ldquo;as published then&rdquo; is chosen, which from 2016
            uses the New York Fed&rsquo;s real-time releases (one per quarter, each taken from about two quarters after its last data point,
            none when the latest is more than a year old). Below zero the rules cannot be followed. Nothing is fitted to the bank&rsquo;s
            decisions here; the Empirical Policy Corner above estimates its own rule instead.
          </p>
          <p>
            Other published estimates of r*, shown as a range for the Fed: Laubach–Williams (New York Fed, US only) and the FOMC&rsquo;s median
            longer-run funds rate in its Summary of Economic Projections, minus the 2% target. The ECB publishes no regular estimate, so the euro
            area has Holston–Laubach–Williams alone.{r_est.length > 0 && <> Latest: {r_est.map(e => `${e.label} ${e.value.toFixed(2)}% (${e.as_of})`).join('; ')}.</>}
          </p>
          <p>
            Rebuilt December 2026. The earlier version fixed r* at 2% and the natural unemployment rate at 4.4% (Fed) and 6.1% (ECB), used the
            unemployment gap as the output gap without Okun&rsquo;s factor, gave its &ldquo;Yellen rule&rdquo; a response of 1.0 to inflation
            instead of 1.5, and fitted a static regression that duplicated the corner above.
          </p>
          <div className="space-y-1.5">
            {REFERENCES.map(x => (
              <div key={x.cite} className="rounded bg-muted/20 p-2">
                <p className="text-foreground">{x.cite}</p>
                <p>{x.use}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function TaylorRulePanel() {
  const [bank, setBank] = useState<'FED' | 'ECB'>('FED');
  const { data, isLoading, error } = useQuery({ queryKey: ['taylor-rules-v2'], queryFn: fetchTaylorRules, staleTime: 1000 * 60 * 30, retry: 1 });
  const r = data ? (bank === 'FED' ? data.fed : data.ecb) : null;
  return (
    <div className="space-y-4">
      <div>
        <div className="flex items-center gap-2">
          <Scale className="w-5 h-5 text-chart-4" />
          <h2 className="text-lg font-bold flex-1">Taylor Rule Corner</h2>
          <div className="flex rounded-md border border-border overflow-hidden text-xs">
            {(['FED', 'ECB'] as const).map(b => (
              <button key={b} onClick={() => setBank(b)} aria-pressed={bank === b}
                className={cn('px-3 py-1', bank === b ? 'bg-primary text-primary-foreground' : 'hover:bg-muted/40')}>
                {b === 'FED' ? 'Fed' : 'ECB'}
              </button>
            ))}
          </div>
        </div>
        <p className="text-xs text-muted-foreground mt-1">
          What the standard published rules prescribe for today&rsquo;s inflation, neutral rate and output gap. Textbook rules, the same for
          both banks: not the bank&rsquo;s own past behaviour (the corner above) and not a forecast.
        </p>
      </div>
      <div className="rounded-xl border bg-card p-4 shadow-sm">
        {isLoading ? (
          <div className="space-y-3"><Skeleton className="h-16 w-full" /><Skeleton className="h-40 w-full" /><Skeleton className="h-56 w-full" /></div>
        ) : error || !data ? (
          <p className="text-center text-xs text-muted-foreground py-6">{error instanceof Error ? error.message : 'Taylor rule data unavailable; refresh to retry.'}</p>
        ) : r ? (
          <BankView key={bank} r={r} />
        ) : (
          <p className="text-center text-xs text-muted-foreground py-6">{bank === 'FED' ? 'Fed' : 'ECB'}: {(bank === 'FED' ? data.errors?.fed : data.errors?.ecb) ?? 'unavailable'}</p>
        )}
      </div>
      {data && <p className="text-[10px] text-muted-foreground text-right">Computed {new Date(data.generated_at).toLocaleString()}</p>}
      <Methodology r_est={r?.rstar_estimates ?? []} />
    </div>
  );
}
