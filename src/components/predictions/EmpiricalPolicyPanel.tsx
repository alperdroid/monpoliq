import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FlaskConical, BookOpen, ChevronDown, ChevronUp } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Skeleton } from '@/components/ui/skeleton';
import { fetchPolicyReaction, type ReactionResult } from '@/lib/api/policy-reaction';

// Empirical Policy Corner: what each bank's own past behaviour implies for today's inflation and slack
// (supabase/functions/_shared/reaction-function.ts). A benchmark, not a forecast: each card shows its record.

const pct = (x: number | null | undefined, d = 2) => (x == null ? '—' : `${x.toFixed(d)}%`);
const pp = (x: number | null | undefined) => (x == null ? '—' : `${x > 0 ? '+' : ''}${x.toFixed(2)}pp`);
const monthYear = (m: string) => new Date(m + '-01T00:00:00Z').toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });

function gapRead(gap: number | null, clear: boolean) {
  if (gap == null) return { text: 'no steady state in the fit', cls: 'text-muted-foreground' };
  if (Math.abs(gap) < 15) return { text: 'in line with the rule', cls: 'text-signal-neutral' };
  const side = gap > 0 ? `${gap}bp below the rule` : `${-gap}bp above the rule`;
  if (!clear) return { text: `${side}, but inside the rule's 90% range: the data cannot tell this gap from zero`, cls: 'text-signal-neutral' };
  return gap > 0
    ? { text: `${side}, outside its 90% range: its past behaviour points to a higher rate`, cls: 'text-signal-hawkish' }
    : { text: `${side}, outside its 90% range: its past behaviour points to a lower rate`, cls: 'text-signal-dovish' };
}
const span = (r: [number, number] | null, unit = '') => (r ? `${r[0].toFixed(2)}${unit} to ${r[1].toFixed(2)}${unit}` : '—');

function Contribution({ label, value, max }: { label: string; value: number | null; max: number }) {
  const w = value == null ? 0 : Math.min(100, (Math.abs(value) / max) * 100);
  return (
    <div className="grid grid-cols-[7rem_1fr_3.5rem] items-center gap-2 text-[11px]">
      <span className="text-muted-foreground">{label}</span>
      <div className="h-1.5 rounded-full bg-muted/40 overflow-hidden">
        <div className={cn('h-full rounded-full', (value ?? 0) >= 0 ? 'bg-signal-hawkish/70' : 'bg-signal-dovish/70')} style={{ width: `${w}%` }} />
      </div>
      <span className="font-mono text-right">{value == null ? '—' : `${value >= 0 ? '+' : ''}${value.toFixed(2)}`}</span>
    </div>
  );
}

function BankCard({ r }: { r: ReactionResult }) {
  const isFed = r.bank === 'FED';
  const read = gapRead(r.gap_bp, r.gap_clear);
  const inf = r.rule.inflation_response, infR = r.ranges.inflation;
  const c = r.contributions;
  const max = Math.max(0.5, ...[c.neutral, c.inflation, c.slack].map(v => Math.abs(v ?? 0)));
  const pace = Math.round((1 - r.rule.smoothing) * 100);
  const one = r.record.oneMonth, six = r.record.sixMonth;
  const marketBetter = six.marketRight > six.ruleRight;
  return (
    <div className={cn('rounded-xl border bg-card p-4 space-y-4 shadow-sm min-w-0', isFed ? 'border-primary/20' : 'border-prediction/20')}>
      <div className="flex items-baseline justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className={cn('w-2 h-2 rounded-full', isFed ? 'bg-primary' : 'bg-prediction')} />
          <h3 className="text-sm font-semibold">{isFed ? 'Federal Reserve' : 'European Central Bank'}</h3>
        </div>
        <span className="text-[10px] text-muted-foreground">latest {monthYear(r.as_of)}{r.at_floor ? ' · at the lower bound' : ''}</span>
      </div>

      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg bg-muted/30 p-2">
          <p className="text-[10px] text-muted-foreground">Policy rate</p>
          <p className="font-mono text-base font-semibold">{pct(r.actual_rate)}</p>
          <p className="text-[9px] text-muted-foreground truncate">{r.labels.rate}</p>
        </div>
        <div className="rounded-lg bg-muted/30 p-2">
          <p className="text-[10px] text-muted-foreground">Rule-implied rate</p>
          <p className="font-mono text-base font-semibold">{pct(r.desired_rate)}</p>
          <p className="text-[9px] text-muted-foreground">90% range {span(r.ranges.desired, '%')}</p>
        </div>
        <div className="rounded-lg bg-muted/30 p-2">
          <p className="text-[10px] text-muted-foreground">Gap</p>
          <p className={cn('font-mono text-base font-semibold', read.cls)}>{r.gap_bp == null ? '—' : `${r.gap_bp > 0 ? '+' : ''}${r.gap_bp}bp`}</p>
          <p className="text-[9px] text-muted-foreground">rule minus policy rate</p>
        </div>
      </div>
      <p className={cn('text-xs', read.cls)}>
        {read.text}. At its usual pace ({pace}% of the way each month) the rule has the rate at {pct(r.next_month_rate)} next month.
      </p>

      <div className="space-y-1.5">
        <p className="text-[10px] uppercase tracking-wider text-muted-foreground">What makes up the rule-implied rate</p>
        <Contribution label="Neutral rate" value={c.neutral} max={max} />
        <Contribution label={`Inflation ${pp(r.inputs.inflation_gap)}`} value={c.inflation} max={max} />
        <Contribution label={`Slack ${pp(r.inputs.slack)}`} value={c.slack} max={max} />
        <p className="text-[10px] text-muted-foreground">
          Inflation: {r.labels.inflation}, minus the 2% target. Slack: {r.labels.slack}; positive means the economy runs hot
          ({r.labels.slack.startsWith('Output gap') ? 'output above its potential' : 'unemployment below its natural rate'}).
        </p>
      </div>

      <div className="rounded-md bg-surface p-2.5 space-y-1 text-[11px]">
        <p className="font-medium">The rule, estimated on {r.rule.n} months off the lower bound ({monthYear(r.rule.from)}–{monthYear(r.rule.to)})</p>
        <p className="text-muted-foreground">
          For each point of inflation above target the rate settles {inf == null ? '—' : inf.toFixed(2)} points higher (90% range {span(infR)}
          {infR && (infR[0] > 1 ? ': more than one for one, so real rates rise with inflation' : infR[1] < 1 ? ': less than one for one' : ': the data cannot say whether it is more or less than one for one')});
          for each point of slack, {r.rule.slack_response == null ? '—' : r.rule.slack_response.toFixed(2)} (90% range {span(r.ranges.slack)}). With inflation at 2% and no slack it
          settles at {pct(r.rule.neutral_rate)}. These long-run responses divide by how slowly the rate moves, so the data pin them down loosely; they shift as months are added.
        </p>
      </div>

      <div className="border-t border-border pt-2 space-y-1 text-[11px]">
        <p className="font-medium">Record <span className="font-normal text-muted-foreground">(each month predicted from earlier months only)</span></p>
        <p className="text-muted-foreground">
          Next month: error {one.rmse.toFixed(2)} points against {one.rmseNoChange.toFixed(2)} for &ldquo;no change&rdquo; ({one.n} months since {monthYear(one.from)}).
        </p>
        <p className="text-muted-foreground">
          Direction over six months, moves of 25bp or more: the rule&rsquo;s gap was right {six.ruleRight} of {six.moves}, market pricing ({r.labels.market} minus the policy rate) {six.marketRight}.
        </p>
        <p className={cn(marketBetter ? 'text-foreground' : 'text-muted-foreground')}>
          {marketBetter
            ? 'Market pricing called the direction better: read the rule as a benchmark of the bank’s own past behaviour, not a forecast.'
            : 'The rule’s gap called the direction about as well as market pricing; still a benchmark rather than a forecast.'}
        </p>
      </div>
    </div>
  );
}

const REFERENCES = [
  { cite: 'Taylor, J. B. (1993). Discretion versus policy rules in practice. Carnegie-Rochester Conference Series on Public Policy, 39, 195–214.',
    use: 'The rule: the policy rate set from inflation and the output (here unemployment) gap.' },
  { cite: 'Clarida, R., Galí, J., & Gertler, M. (2000). Monetary policy rules and macroeconomic stability: evidence and some theory. Quarterly Journal of Economics, 115(1), 147–180.',
    use: 'The estimated form: an inertial rule, the rate moving part of the way each period towards its desired level; a response above one to inflation.' },
  { cite: 'Orphanides, A. (2001). Monetary policy rules based on real-time data. American Economic Review, 91(4), 964–985.',
    use: 'Why only data published by each month end is used (inflation one month late, euro-area unemployment two).' },
  { cite: 'Gerdesmeier, D., & Roffia, B. (2003). Empirical estimates of reaction functions for the euro area. ECB Working Paper No. 206.',
    use: 'The same kind of rule estimated for the ECB.' },
  { cite: 'Holston, K., Laubach, T., & Williams, J. C. (2023). Measuring the natural rate of interest after COVID-19. Federal Reserve Bank of New York Staff Reports, 1063 (estimates and real-time vintages updated quarterly).',
    use: 'The euro-area output gap used as the ECB’s slack, and its real-time vintages used to test it.' },
];

function Methodology() {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-xl border bg-card p-3 space-y-2">
      <button onClick={() => setOpen(!open)} className="flex items-center gap-2 w-full text-left">
        <BookOpen className="w-3.5 h-3.5 text-primary" />
        <span className="text-[10px] uppercase tracking-widest text-muted-foreground font-medium flex-1">Method, what was tried, and references</span>
        {open ? <ChevronUp className="w-3.5 h-3.5 text-muted-foreground" /> : <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />}
      </button>
      {open && (
        <div className="space-y-2 text-[11px] text-muted-foreground">
          <p>
            Each month the rate is regressed on the previous month&rsquo;s rate, inflation minus 2% and slack, on every month since 1999 that was not at
            the lower bound (where the rate cannot follow the rule down). The rule-implied rate is where that relation settles for today&rsquo;s inputs.
            Re-estimated from published data on each refresh (FRED, the ECB Data Portal, Eurostat); nothing is a fixed coefficient, and no AI is used.
            Ranges are 90% intervals from Newey–West standard errors (delta method).
          </p>
          <p>
            How loosely: checked in December 2026, the Fed&rsquo;s response to inflation was 1.59 on all months, 0.21 up to 2008, 0.94 without the
            2022–23 hikes and 2.00 since 2015. Core inflation barely moved for most of the sample, so one episode carries much of the estimate.
            Read the rule-implied rate with its range, not as a point.
          </p>
          <p>
            Chosen in December 2026 from three versions fixed in advance and judged walk-forward from 2005: this macro rule; plus financial stress
            (Chicago Fed NFCI, ECB CISS); plus market pricing (2-year rate minus the policy rate). Financial stress made the long-run responses unstable
            and the record worse. Market pricing improved the one-month forecast but left no meaningful rule (the rate would never settle), and it is
            already shown as the market&rsquo;s own view on Predictions. The earlier version of this corner (fixed coefficients from an external notebook,
            fixed &ldquo;regime probabilities&rdquo;, a US corporate yield as the euro &ldquo;credit spread&rdquo;) was replaced.
          </p>
          <p>
            Slack, tested in December 2026 with the rule fixed beforehand (adopt only if better on one measure and worse on neither, judged
            from 2016 with the output gap as the New York Fed published it at the time): its output-gap estimate (Holston–Laubach–Williams)
            replaced the ECB&rsquo;s unemployment gap (one-month error 0.118 against 0.126, direction 23 against 21 of 30 moves, April 2023 to
            December 2026; a short window, and from 2005 with today&rsquo;s estimates it was slightly worse, 42 against 45 of 70). For the Fed it
            did worse (0.254 against 0.231, 38 against 39 of 52) and on the full history implied a neutral rate of −2%, so the Fed keeps the
            unemployment gap.
          </p>
          <div className="space-y-1.5">
            {REFERENCES.map(r => (
              <div key={r.cite} className="rounded bg-muted/20 p-2">
                <p className="text-foreground">{r.cite}</p>
                <p>{r.use}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function EmpiricalPolicyPanel() {
  const { data, isLoading, error } = useQuery({ queryKey: ['policy-reaction-v2'], queryFn: fetchPolicyReaction, staleTime: 1000 * 60 * 30, retry: 1 });
  return (
    <div className="space-y-4">
      <div>
        <div className="flex items-center gap-2">
          <FlaskConical className="w-5 h-5 text-primary" />
          <h2 className="text-lg font-bold">Empirical Policy Corner</h2>
        </div>
        <p className="text-xs text-muted-foreground mt-1">
          The rate each bank has set in the past for inflation and slack like today&rsquo;s, estimated from its own record since 1999. A benchmark of
          its past behaviour, not a forecast: each card shows how it has done.
        </p>
      </div>
      {isLoading ? (
        <div className="grid lg:grid-cols-2 gap-4"><Skeleton className="h-96" /><Skeleton className="h-96" /></div>
      ) : error || !data ? (
        <p className="rounded-xl border border-border bg-card p-4 text-center text-xs text-muted-foreground">
          {error instanceof Error ? error.message : 'Empirical policy data unavailable; refresh to retry.'}
        </p>
      ) : (
        <>
          <div className="grid lg:grid-cols-2 gap-4">
            {data.fed ? <BankCard r={data.fed} /> : <p className="text-xs text-muted-foreground">Fed: {data.errors?.fed ?? 'unavailable'}</p>}
            {data.ecb ? <BankCard r={data.ecb} /> : <p className="text-xs text-muted-foreground">ECB: {data.errors?.ecb ?? 'unavailable'}</p>}
          </div>
          <p className="text-[10px] text-muted-foreground text-right">Estimated {new Date(data.generated_at).toLocaleString()}</p>
          <Methodology />
        </>
      )}
    </div>
  );
}
