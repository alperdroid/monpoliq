import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { History, User } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { StanceGauge } from '@/components/analytics/StanceGauge';
import { SignalBadge } from '@/components/analytics/SignalBadge';
import { getCommunicationHistory, type CommunicationHistoryItem } from '@/lib/api/sentiment';
import { formerMembers, speakerOf, HISTORY_VERIFIED, type RosterMember } from '@/data/committee-roster';

/**
 * Members who left their seat since 2015, with what they said while in it. Their communications
 * are older than the two years the pages load, so the history is read on demand (light columns).
 */

export interface FormerSpeaker {
  member: RosterMember;
  count: number;
  scored: number;
  average_tone: number;
  latest: string;
}

/** One pass over the items: each communication goes to the seat its speaker held on its date. */
export function deriveFormerSpeakers(items: CommunicationHistoryItem[], members = formerMembers()): FormerSpeaker[] {
  const wanted = new Set(members);
  const bySeat = new Map<RosterMember, CommunicationHistoryItem[]>();
  for (const it of items) {
    const m = speakerOf(it.title, it.bank, it.item_date);
    if (!m || !wanted.has(m)) continue;
    if (!bySeat.has(m)) bySeat.set(m, []);
    bySeat.get(m)!.push(it);
  }
  return members.flatMap(member => {
    const matched = bySeat.get(member) ?? [];
    if (!matched.length) return [];
    const scored = matched.filter(i => Math.abs(i.net_score) > 0.001);
    const avg = scored.length ? Math.round(scored.reduce((s, i) => s + i.net_score, 0) / scored.length * 1000) / 1000 : 0;
    return [{
      member, count: matched.length, scored: scored.length, average_tone: avg,
      latest: matched.reduce((d, i) => (i.item_date > d ? i.item_date : d), ''),
    }];
  });
}

const monthYear = (d?: string) => (d ? new Date(`${d.length === 7 ? `${d}-01` : d}T00:00:00Z`)
  .toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' }) : '');
const tenure = (m: RosterMember) => `${m.since ? monthYear(m.since) : 'before 2015'} – ${monthYear(m.until)}`;

export function FormerMembers({ bankFilter, searchQuery }: { bankFilter: string; searchQuery: string }) {
  const [open, setOpen] = useState(false);
  const { data: history = [], isLoading, error } = useQuery({
    queryKey: ['communication-history'],
    queryFn: getCommunicationHistory,
    enabled: open,
    staleTime: 1000 * 60 * 30,
  });

  const speakers = useMemo(() => deriveFormerSpeakers(history), [history]);
  const shown = speakers.filter(s =>
    (bankFilter === 'all' || s.member.bank === bankFilter) &&
    (!searchQuery || s.member.name.toLowerCase().includes(searchQuery.toLowerCase())));

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold flex items-center gap-2"><History className="w-4 h-4 text-muted-foreground" /> Former members (since 2015)</h2>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            {formerMembers().length} seats left since 2015 · dates from official sources, verified {HISTORY_VERIFIED} · tone while in that seat
          </p>
        </div>
        <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setOpen(o => !o)}>
          {open ? 'Hide' : 'Show former members'}
        </Button>
      </div>

      {open && isLoading && <p className="text-xs text-muted-foreground">Loading the communication history…</p>}
      {open && error && <p className="text-xs text-destructive">Could not load the history: {(error as Error).message}</p>}
      {open && !isLoading && !error && shown.length === 0 && (
        <div className="rounded-lg border border-border bg-card p-6 text-center">
          <p className="text-sm text-muted-foreground">
            {speakers.length === 0
              ? 'No stored communications by former members yet. Import the history from the admin page (Import history).'
              : 'No former members match your filters.'}
          </p>
        </div>
      )}

      {open && shown.length > 0 && (
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
          {shown.map(({ member, count, scored, average_tone, latest }) => (
            <div key={`${member.name}|${member.institution}|${member.until}`} className="rounded-lg border border-border bg-card p-4 space-y-3">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-surface flex items-center justify-center">
                    <User className="w-5 h-5 text-muted-foreground" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold">{member.name}</p>
                    <p className="text-[11px] text-muted-foreground">{member.role}</p>
                  </div>
                </div>
                <SignalBadge label={member.bank} variant="info" />
              </div>
              <p className="text-[10px] text-muted-foreground">{member.institution} · {tenure(member)}</p>
              <StanceGauge value={average_tone} label="Average Tone" size="sm" showLabels={false} />
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Comms</p>
                  <p className="text-sm font-mono font-semibold">{count}</p>
                </div>
                <div>
                  <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Scored</p>
                  <p className="text-sm font-mono font-semibold">{scored}</p>
                </div>
              </div>
              <div className="flex justify-between text-[10px] text-muted-foreground pt-1 border-t border-border">
                <span>{member.note ?? ''}</span>
                <span className="font-mono">{latest ? `Latest: ${monthYear(latest)}` : '—'}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
