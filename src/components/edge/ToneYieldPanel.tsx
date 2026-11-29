import { useMemo, useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine, Cell, CartesianGrid } from 'recharts';
import { ArrowLeftRight } from 'lucide-react';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import { weeklyToneYield, leadLagToneYield, responseMap, MIN_WEEKS, type WeekStatus, type LeadVerdict, type LeadLagResult } from '@/lib/tone-yield';
import type { Item, Obs } from '@/lib/edge-signals';
import { EdgeCard, signed } from './EdgeCard';

type Bank = 'FED' | 'ECB';

const VERDICT: Record<LeadVerdict, { text: string; sub: string }> = {
  'yields-lead': { text: 'Yields move first', sub: 'the committee\'s tone follows the 2-year yield' },
  'tone-leads': { text: 'Words move first', sub: 'the 2-year yield follows what the committee says' },
  'no-link': { text: 'No clear lead', sub: 'neither moves the other measurably' },
  'too-little-data': { text: 'Too little data', sub: `needs ${MIN_WEEKS} weeks with communications` },
};

const STATUS: Record<WeekStatus, { label: string; cls: string }> = {
  followed: { label: 'Followed', cls: 'bg-muted text-foreground' },
  pushback: { label: 'Pushback', cls: 'bg-prediction/15 text-prediction font-semibold' },
  muted: { label: 'Muted', cls: 'text-muted-foreground' },
  'no-move': { label: 'No move', cls: 'text-muted-foreground' },
};

const bp = (x: number | null | undefined) => (x == null ? '—' : `${x > 0 ? '+' : ''}${x.toFixed(0)}bp`);
const shortDate = (d: string) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const monthYear = (d: string) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });

/** "(not stable)" when the halves disagree; "(weak)" when the deciding correlation is under 1.5× the chance band. */
function qualifier(l: LeadLagResult): string {
  if (l.verdict === 'no-link' || l.verdict === 'too-little-data') return '';
  if (!l.stable) return ' (not stable)';
  const c = Math.abs((l.verdict === 'tone-leads' ? l.after : l.before) ?? 0);
  return l.band != null && c < 1.5 * l.band ? ' (weak)' : '';
}

export function ToneYieldPanel({ items, yields, asOf, loading = false, source }: {
  items: Item[];
  yields: Record<Bank, Obs[]> | null;
  asOf: string;
  loading?: boolean;
  source?: string;
}) {
  const [bank, setBank] = useState<Bank>('FED');
  const view = useMemo(() => {
    const y = yields?.[bank];
    if (!y?.length) return null;
    const weeks = weeklyToneYield(items, bank, y, y[0].date, asOf);
    const lead = leadLagToneYield(weeks);
    const resp = responseMap(weeks);
    // the latest two-week yield move, whether or not anyone spoke
    const last = weeks.filter(w => w.dYieldBp != null).slice(-2);
    const recentMove = last.length === 2 ? last[0].dYieldBp! + last[1].dYieldBp! : null;
    return { weeks, lead, resp, recentMove, recentTo: last[1]?.date ?? null };
  }, [items, yields, bank, asOf]);

  const lead = view?.lead;
  const resp = view?.resp;
  const recent = resp ? [...resp.weeks].reverse().slice(0, 10) : [];
  const moved = view?.recentMove != null && resp && Math.abs(view.recentMove) >= resp.moveBp;
  const expect = lead?.verdict === 'yields-lead' && lead.stable && moved && view?.recentMove != null
    ? `Yields ${view.recentMove > 0 ? 'rose' : 'fell'} ${Math.abs(view.recentMove).toFixed(0)}bp in the two weeks to ${shortDate(view.recentTo!)}: on this pattern, expect the committee's tone to ${view.recentMove > 0 ? 'firm' : 'soften'}. If it doesn't, that is pushback.`
    : view?.recentMove != null
      ? `Yields ${view.recentMove >= 0 ? 'up' : 'down'} ${Math.abs(view.recentMove).toFixed(0)}bp in the last two weeks${moved ? '' : ', a small move'}.`
      : null;

  return (
    <EdgeCard
      icon={ArrowLeftRight}
      title="1 · Who moves first: words or yields"
      what="Each week, how the committee's tone shifted against its own previous eight weeks, compared with the 2-year yield in the two weeks before and after. Shows which one tends to move first, and flags weeks when members pushed back against a yield move instead of following it."
      read="How to read it: bars left of zero compare the tone shift with earlier yield moves, bars right of zero with later ones; bars beyond the dashed lines are unlikely to be chance. Tone is read against its own recent weeks because long hawkish or dovish stretches (2020, 2022–23) otherwise line up with yield trends at every lag. A turn in which words and yields move together can still look like a lead, so the result is checked on each half of the sample. Pushback: tone shifting against the yield move just before it."
      right={
        <Tabs value={bank} onValueChange={v => setBank(v as Bank)}>
          <TabsList className="h-7">
            <TabsTrigger value="FED" className="text-xs px-3 h-6">Fed</TabsTrigger>
            <TabsTrigger value="ECB" className="text-xs px-3 h-6">ECB</TabsTrigger>
          </TabsList>
        </Tabs>
      }
    >
      {loading ? (
        <p className="text-xs text-muted-foreground py-4 text-center">Loading 2-year yields…</p>
      ) : !view || !lead || !resp ? (
        <p className="text-xs text-muted-foreground py-4 text-center">Market history unavailable: neither the backend nor the Treasury / ECB sources answered.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
            <div className="col-span-2 md:col-span-1">
              <p className="text-muted-foreground">Verdict</p>
              <p className="text-base font-semibold">{VERDICT[lead.verdict].text}{qualifier(lead)}</p>
              <p className="text-[10px] text-muted-foreground">{VERDICT[lead.verdict].sub} · {lead.n} weeks{lead.from ? ` since ${monthYear(lead.from)}` : ''}</p>
              {lead.halves && lead.halves.length === 2 && (
                <p className="text-[10px] text-muted-foreground">
                  {lead.halves.map(h => `${monthYear(h.from)}–${monthYear(h.to)}: before ${signed(h.before)}, after ${signed(h.after)}`).join(' · ')}
                </p>
              )}
            </div>
            <div>
              <p className="text-muted-foreground">Tone shift vs yields 2 wks before</p>
              <p className={cn('font-mono text-base', lead.before != null && lead.band != null && Math.abs(lead.before) > lead.band ? 'font-semibold text-foreground' : 'text-muted-foreground')}>{signed(lead.before)}</p>
            </div>
            <div>
              <p className="text-muted-foreground">Tone shift vs yields 2 wks after</p>
              <p className={cn('font-mono text-base', lead.after != null && lead.band != null && Math.abs(lead.after) > lead.band ? 'font-semibold text-foreground' : 'text-muted-foreground')}>{signed(lead.after)}</p>
            </div>
            <div>
              <p className="text-muted-foreground">Chance band</p>
              <p className="font-mono text-base text-muted-foreground">{lead.band == null ? '—' : `±${lead.band.toFixed(2)}`}</p>
            </div>
          </div>

          {expect && <p className="text-xs rounded-md bg-surface px-3 py-2">{expect}</p>}

          <div className="grid lg:grid-cols-2 gap-4">
            <div>
              <p className="text-[11px] text-muted-foreground mb-1">Tone this week vs the weekly yield change k weeks away</p>
              <div className="h-40">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={lead.profile} margin={{ top: 4, right: 4, left: -24, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                    <XAxis dataKey="k" tick={{ fontSize: 9 }} stroke="hsl(var(--muted-foreground))"
                      tickFormatter={k => (k === 0 ? 'same' : k < 0 ? `${-k}w before` : `${k}w after`)} interval={1} />
                    <YAxis tick={{ fontSize: 9 }} stroke="hsl(var(--muted-foreground))" domain={[-0.5, 0.5]} />
                    <Tooltip contentStyle={{ fontSize: 11, background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))' }}
                      labelFormatter={k => (k === 0 ? 'Same week' : Number(k) < 0 ? `Yield change ${-Number(k)} week(s) before` : `Yield change ${k} week(s) after`)}
                      formatter={(v: number) => [signed(v), 'Correlation']} />
                    <ReferenceLine y={0} stroke="hsl(var(--muted-foreground))" />
                    {lead.band != null && <ReferenceLine y={lead.band} stroke="hsl(var(--muted-foreground))" strokeDasharray="3 3" />}
                    {lead.band != null && <ReferenceLine y={-lead.band} stroke="hsl(var(--muted-foreground))" strokeDasharray="3 3" />}
                    <Bar dataKey="corr" isAnimationActive={false}>
                      {lead.profile.map(p => (
                        <Cell key={p.k} fill={p.corr != null && lead.band != null && Math.abs(p.corr) > lead.band ? 'hsl(var(--prediction))' : 'hsl(var(--muted-foreground) / 0.35)'} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <p className="text-[10px] text-muted-foreground mt-1">
                After pushback, yields moved the committee's way {resp.pushbackHit.hits} of {resp.pushbackHit.total} times;
                after following, yields kept going {resp.followHit.hits} of {resp.followHit.total} times (next two weeks).
              </p>
            </div>
            <div className="min-w-0">
              <p className="text-[11px] text-muted-foreground mb-1">Recent weeks with communications</p>
              <div className="overflow-x-auto">
                <table className="w-full text-[11px]">
                  <thead>
                    <tr className="text-[9px] uppercase tracking-wider text-muted-foreground border-b border-border">
                      <th className="text-left font-medium py-1">Week to</th>
                      <th className="text-right font-medium">Yields before</th>
                      <th className="text-right font-medium">Tone</th>
                      <th className="text-right font-medium">Shift</th>
                      <th className="text-left font-medium pl-3">Response</th>
                      <th className="text-right font-medium">Yields after</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recent.map(w => (
                      <tr key={w.date} className="border-b border-border/50">
                        <td className="py-1 font-mono">{shortDate(w.date)}</td>
                        <td className="text-right font-mono">{bp(w.yieldBefore)}</td>
                        <td className="text-right font-mono text-muted-foreground">{signed(w.tone)}</td>
                        <td className={cn('text-right font-mono', w.toneZ > 0.5 ? 'text-signal-hawkish' : w.toneZ < -0.5 ? 'text-signal-dovish' : '')}>{signed(w.shift)}</td>
                        <td className="pl-3"><span className={cn('rounded px-1.5 py-0.5', STATUS[w.status].cls)}>{STATUS[w.status].label}</span></td>
                        <td className="text-right font-mono text-muted-foreground">{bp(w.yieldAfter)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-[10px] text-muted-foreground mt-1">A move is two-week yields beyond ±{resp.moveBp.toFixed(0)}bp; a shift counts as leaning when half a standard deviation from zero (tone against the previous eight weeks).</p>
            </div>
          </div>
          {source && <p className="text-[10px] text-muted-foreground">2-year yields: {source}</p>}
        </>
      )}
    </EdgeCard>
  );
}
