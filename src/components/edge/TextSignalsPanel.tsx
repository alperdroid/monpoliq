import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { FileDiff, Mic, BookOpen, ScrollText } from 'lucide-react';
import { cn } from '@/lib/utils';
import { COMMITTEE_ROSTER, isCurrent, isFomcVoter } from '@/data/committee-roster';
import { EdgeCard, signed, toneClass } from './EdgeCard';
import { useAuth } from '@/hooks/useAuth';
import { canRecomputeTextSignals, recomputeTextSignals } from '@/lib/api/text-signal-refresh';

interface Vote { for: number | null; against: number | null; dissenters: string | null; preferred: 'hike' | 'cut' | null }
export interface StatementRow { bank: string; meeting: string; previous: string; url: string; level: number; marginal: number | null; added: string[]; removed: string[]; vote: Vote | null }
interface PresserRow { bank: string; meeting: string; url: string; prepared: number | null; answers: number | null; gap: number | null; questions: number }
interface MinutesRow { bank: string; meeting: string; published?: string; minutes: number; presser: number; gap: number }
interface BeigeEdition { edition: string; url: string; districts: { district: string; score: number | null; n: number; url: string }[] }
export interface TextSignals { statements: StatementRow[]; pressers: PresserRow[]; minutes_vs_presser: MinutesRow[]; beige_book: BeigeEdition[]; generated_at: string }

export async function fetchTextSignals(): Promise<TextSignals | null> {
  const { data, error } = await supabase.from('analysis_cache').select('result')
    .eq('analysis_type', 'text-signals').eq('bank', 'ALL').eq('data_hash', 'latest').maybeSingle();
  if (error) throw new Error(error.message);
  return (data?.result as unknown as TextSignals) ?? null;
}

const avg = (xs: (number | null)[]) => { const v = xs.filter((x): x is number => x != null); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };

function BankTabs({ bank, setBank }: { bank: 'FED' | 'ECB'; setBank: (b: 'FED' | 'ECB') => void }) {
  return (
    <Tabs value={bank} onValueChange={v => setBank(v as 'FED' | 'ECB')}>
      <TabsList className="h-7">
        <TabsTrigger value="FED" className="text-xs px-3 h-6">Fed</TabsTrigger>
        <TabsTrigger value="ECB" className="text-xs px-3 h-6">ECB</TabsTrigger>
      </TabsList>
    </Tabs>
  );
}

function StatementChanges({ rows }: { rows: StatementRow[] }) {
  const [bank, setBank] = useState<'FED' | 'ECB'>('FED');
  const shown = rows.filter(r => r.bank === bank).sort((a, b) => b.meeting.localeCompare(a.meeting));
  const latest = shown[0];
  return (
    <EdgeCard icon={FileDiff} title="4 · Marginal statement tone"
      what="Only what changed: the sentences added to and removed from each decision statement compared with the previous one, scored with the frozen scorer. Markets react to the change in wording, not to the unchanged boilerplate."
      read="How to read it: marginal tone > 0 means the new wording is more hawkish than what it replaced. Dissents come from the statement's vote; a dissent for a hike before a hike is the textbook early signal."
      right={<BankTabs bank={bank} setBank={setBank} />}>
      {!shown.length ? <p className="text-xs text-muted-foreground">No statements compared yet.</p> : (
        <>
          <div>
            <div className="grid grid-cols-12 gap-2 pb-1 text-[9px] uppercase tracking-wider text-muted-foreground border-b border-border">
              <div className="col-span-2">Meeting</div><div className="col-span-2">Marginal</div><div className="col-span-2">Whole doc</div><div className="col-span-6">{bank === 'FED' ? 'Vote / dissents' : 'Sentences changed'}</div>
            </div>
            {shown.map(r => (
              <div key={r.meeting} className="grid grid-cols-12 gap-2 py-1 border-b border-border/50 text-[11px]">
                <a className="col-span-2 font-mono underline-offset-2 hover:underline" href={r.url} target="_blank" rel="noreferrer">{r.meeting}</a>
                <div className={cn('col-span-2 font-mono font-semibold', toneClass(r.marginal))}>{signed(r.marginal)}</div>
                <div className={cn('col-span-2 font-mono', toneClass(r.level))}>{signed(r.level)}</div>
                <div className="col-span-6 truncate text-muted-foreground">
                  {bank === 'FED' && r.vote
                    ? r.vote.dissenters ? <span className={r.vote.preferred === 'hike' ? 'text-signal-hawkish' : r.vote.preferred === 'cut' ? 'text-signal-dovish' : ''}>
                        {r.vote.for != null ? `${r.vote.for}–${r.vote.against} · ` : ''}{r.vote.dissenters}{r.vote.preferred ? ` (wanted a ${r.vote.preferred})` : ''}</span>
                      : r.vote.for != null ? `${r.vote.for}–${r.vote.against}, unanimous` : 'unanimous'
                    : `+${r.added.length} / −${r.removed.length}`}
                </div>
              </div>
            ))}
          </div>
          {latest && (
            <details className="text-[11px]">
              <summary className="cursor-pointer text-muted-foreground">What changed on {latest.meeting}</summary>
              <div className="mt-2 space-y-1">
                {latest.added.map(s => <p key={'a' + s} className="text-signal-hawkish/90"><span className="font-mono">+ </span>{s}</p>)}
                {latest.removed.map(s => <p key={'r' + s} className="text-muted-foreground line-through decoration-muted-foreground/40"><span className="font-mono no-underline">− </span>{s}</p>)}
              </div>
            </details>
          )}
        </>
      )}
    </EdgeCard>
  );
}

function PresserSplit({ rows, minutes }: { rows: PresserRow[]; minutes: MinutesRow[] }) {
  const [bank, setBank] = useState<'FED' | 'ECB'>('ECB');
  const shown = rows.filter(r => r.bank === bank).sort((a, b) => b.meeting.localeCompare(a.meeting));
  const mins = minutes.filter(r => r.bank === bank);
  const g = avg(shown.map(r => r.gap)), mg = avg(mins.map(r => r.gap));
  return (
    <EdgeCard icon={Mic} title="5 · Off-script: prepared remarks vs Q&A"
      what={`The ${bank === 'FED' ? 'Chair' : 'President'}'s prepared statement against their own answers in the press conference Q&A (reporters' questions removed), and the ${bank === 'FED' ? 'minutes' : 'account'} published weeks later against the press conference.`}
      read="How to read it: a Q&A gap < 0 means the answers were softer than the script. A minutes gap > 0 means the full committee record came out more hawkish than the press conference sounded — a known market mover."
      right={<BankTabs bank={bank} setBank={setBank} />}>
      <div className="grid grid-cols-2 gap-3 text-xs">
        <div><p className="text-muted-foreground">Average Q&A gap ({shown.length} pressers)</p><p className={cn('font-mono font-semibold', toneClass(g))}>{signed(g)}</p></div>
        <div><p className="text-muted-foreground">Average {bank === 'FED' ? 'minutes' : 'account'} − press conference</p><p className={cn('font-mono font-semibold', toneClass(mg))}>{signed(mg)}</p></div>
      </div>
      <div>
        <div className="grid grid-cols-12 gap-2 pb-1 text-[9px] uppercase tracking-wider text-muted-foreground border-b border-border">
          <div className="col-span-3">Meeting</div><div className="col-span-2">Prepared</div><div className="col-span-2">Answers</div><div className="col-span-2">Q&A gap</div><div className="col-span-3">{bank === 'FED' ? 'Minutes' : 'Account'} gap</div>
        </div>
        {shown.map(r => {
          const m = mins.find(x => x.meeting === r.meeting);
          return (
            <div key={r.meeting} className="grid grid-cols-12 gap-2 py-1 border-b border-border/50 text-[11px]">
              <a className="col-span-3 font-mono hover:underline" href={r.url} target="_blank" rel="noreferrer">{r.meeting}</a>
              <div className={cn('col-span-2 font-mono', toneClass(r.prepared))}>{signed(r.prepared)}</div>
              <div className={cn('col-span-2 font-mono', toneClass(r.answers))}>{signed(r.answers)}</div>
              <div className={cn('col-span-2 font-mono font-semibold', toneClass(r.gap))}>{signed(r.gap)}</div>
              <div className={cn('col-span-3 font-mono', toneClass(m?.gap))}>{m ? signed(m.gap) : '—'}</div>
            </div>
          );
        })}
      </div>
    </EdgeCard>
  );
}

function BeigeBook({ editions }: { editions: BeigeEdition[] }) {
  const [cur, prev] = editions;
  if (!cur) return null;
  const year = new Date().getFullYear();
  const president = (district: string) => COMMITTEE_ROSTER.find(m => m.fedBank === district && isCurrent(m));
  return (
    <EdgeCard icon={BookOpen} title="7 · Beige Book by district"
      what={`Each Reserve Bank's section of the ${cur.edition} Beige Book, scored with the frozen scorer, with the change from the ${prev?.edition ?? 'previous'} edition. Released two weeks before each FOMC meeting, it shows what each president hears from their district.`}
      read="How to read it: a district turning hawkish (prices, wages, tight labour) leads its president's tone. The voter column marks presidents who vote this year or next."
      right={<a href={cur.url} target="_blank" rel="noreferrer" className="text-[10px] text-muted-foreground hover:underline">Source</a>}>
      <div className="grid grid-cols-12 gap-2 pb-1 text-[9px] uppercase tracking-wider text-muted-foreground border-b border-border">
        <div className="col-span-3">District</div><div className="col-span-3">President</div><div className="col-span-2">Votes</div><div className="col-span-2">{cur.edition}</div><div className="col-span-2">Change</div>
      </div>
      {cur.districts.map(d => {
        const p = president(d.district), before = prev?.districts.find(x => x.district === d.district)?.score ?? null;
        const ch = d.score != null && before != null ? d.score - before : null;
        const votes = p ? [year, year + 1].filter(y => isFomcVoter(p, y)) : [];
        return (
          <div key={d.district} className="grid grid-cols-12 gap-2 py-1 border-b border-border/50 text-[11px]">
            <a className="col-span-3 hover:underline" href={d.url} target="_blank" rel="noreferrer">{d.district}</a>
            <div className="col-span-3 truncate text-muted-foreground">{p?.name ?? '—'}</div>
            <div className="col-span-2 font-mono text-muted-foreground">{d.district === 'New York' ? 'always' : votes.join(', ') || '—'}</div>
            <div className={cn('col-span-2 font-mono', toneClass(d.score))}>{signed(d.score)}</div>
            <div className={cn('col-span-2 font-mono font-semibold', toneClass(ch, 0.1))}>{signed(ch)}</div>
          </div>
        );
      })}
    </EdgeCard>
  );
}

export function TextSignalsPanel() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const [refreshing, setRefreshing] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const accessKey = ['text-signals-access', user?.id];
  const { data: canRecompute = false } = useQuery({
    queryKey: accessKey,
    queryFn: () => canRecomputeTextSignals(!!user),
    enabled: !!user,
    staleTime: 1000 * 60 * 5,
  });
  const { data, isLoading, error } = useQuery({ queryKey: ['text-signals'], queryFn: fetchTextSignals, staleTime: 1000 * 60 * 30 });

  const refresh = async () => {
    if (!user || !canRecompute || refreshing) return;
    setRefreshing(true); setMsg(null);
    try {
      const result = await recomputeTextSignals();
      setMsg(result.message);
      if (result.denied) qc.setQueryData(accessKey, false);
      if (result.ok) await qc.invalidateQueries({ queryKey: ['text-signals'] });
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-muted-foreground">
        <span className="flex items-center gap-1.5"><ScrollText className="w-3.5 h-3.5" />
          Document signals {data?.generated_at ? `· computed ${new Date(data.generated_at).toLocaleString()}` : ''}</span>
        <span className="flex flex-wrap items-center gap-2">
          {msg && <span role="status">{msg}</span>}
          {canRecompute && user && <Button size="sm" variant="outline" className="h-7 text-[13px]" disabled={refreshing} onClick={refresh}>{refreshing ? 'Computing…' : 'Recompute (admin)'}</Button>}
        </span>
      </div>
      {isLoading ? null : error ? <p className="text-xs text-muted-foreground">Document signals unavailable: {(error as Error).message}</p>
        : !data ? <p className="text-xs text-muted-foreground rounded-lg border border-border bg-card p-4">Document signals have not been computed yet. An admin can run "Recompute".</p>
        : (
          <>
            <div className="grid lg:grid-cols-2 gap-4">
              <StatementChanges rows={data.statements} />
              <PresserSplit rows={data.pressers} minutes={data.minutes_vs_presser} />
            </div>
            <BeigeBook editions={data.beige_book} />
          </>
        )}
    </div>
  );
}
