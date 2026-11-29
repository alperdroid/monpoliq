import { useParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { SignalBadge } from '@/components/analytics/SignalBadge';
import { StanceGauge } from '@/components/analytics/StanceGauge';
import { MetricCard } from '@/components/analytics/MetricCard';
import { ScoreProvenanceBadges } from '@/components/analytics/ScoreProvenanceBadges';
import { Skeleton } from '@/components/ui/skeleton';
import { ArrowLeft, ExternalLink } from 'lucide-react';
import { frozenOf } from '@/lib/scoring-provenance';
import { speakerOf } from '@/data/committee-roster';
import { CENTRAL_BANK_MEETINGS } from '@/data/meeting-schedule';
import { documentTier, TIER_LABEL } from '@/lib/scoring-weights';
import type { SentimentItem as BaseItem } from '@/lib/api/sentiment';

type SentimentItem = BaseItem & { id: string };

/** One stored communication or data release (sentiment_items row), with its frozen-scorer evidence. */
const EventDetail = () => {
  const { eventId } = useParams<{ eventId: string }>();
  const { data: event, isLoading } = useQuery({
    queryKey: ['event', eventId],
    enabled: !!eventId,
    queryFn: async () => {
      const { data, error } = await supabase.from('sentiment_items').select('*').eq('id', eventId!).maybeSingle();
      if (error) throw new Error(error.message);
      return (data as unknown as SentimentItem) ?? null;
    },
  });
  const speaker = event && !event.is_statistical ? speakerOf(event.title, event.bank, event.item_date) : null;

  const { data: related = [] } = useQuery({
    queryKey: ['event-related', eventId, speaker?.name],
    enabled: !!event,
    queryFn: async () => {
      const from = new Date(new Date(event!.item_date).getTime() - 120 * 86400000).toISOString().slice(0, 10);
      const { data } = await supabase.from('sentiment_items').select('id, bank, title, item_date, net_score, is_statistical, source')
        .eq('bank', event!.bank).eq('is_statistical', event!.is_statistical).gte('item_date', from)
        .order('item_date', { ascending: false }).limit(400);
      return (data ?? []) as unknown as SentimentItem[];
    },
  });

  if (isLoading) return <Skeleton className="h-64 w-full" />;
  if (!event) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-2">
        <p className="text-muted-foreground">Item not found</p>
        <Link to="/events" className="text-xs text-primary hover:underline">Back to Events</Link>
      </div>
    );
  }

  const frozen = frozenOf(event);
  const pd = (event.policy_dimensions || {}) as Record<string, unknown>;
  const dims = ['inflation_persistence', 'policy_stance', 'growth_labor_drag'].filter(k => typeof pd[k] === 'number');
  const nextMeeting = CENTRAL_BANK_MEETINGS.find(m => m.bank === event.bank && m.date >= event.item_date);
  const daysTo = nextMeeting ? Math.round((new Date(nextMeeting.date).getTime() - new Date(event.item_date).getTime()) / 86400000) : null;
  const bySpeaker = speaker ? related.filter(r => r.id !== event.id && speakerOf(r.title, r.bank, r.item_date) === speaker).slice(0, 8) : [];
  const sameCycle = nextMeeting
    ? related.filter(r => r.id !== event.id && r.item_date <= nextMeeting.date
        && !CENTRAL_BANK_MEETINGS.some(m => m.bank === event.bank && m.date > r.item_date && m.date < nextMeeting.date)).slice(0, 8)
    : [];
  const tier = event.is_statistical ? null : documentTier(event.source || '', event.title || '');
  const fmt = (x: unknown) => (typeof x === 'number' ? `${x > 0 ? '+' : ''}${x.toFixed(2)}` : '—');

  return (
    <div className="space-y-6 animate-slide-in max-w-5xl">
      <Link to="/events" className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors">
        <ArrowLeft className="w-3.5 h-3.5" /> Back to Events
      </Link>

      <div className="flex items-start justify-between gap-4">
        <div className="space-y-2 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <SignalBadge label={event.bank} variant="info" size="md" />
            <SignalBadge label={event.source} variant="neutral" size="md" />
            {event.label && <SignalBadge label={event.label} variant={event.label.includes('hawk') ? 'hawkish' : event.label.includes('dov') ? 'dovish' : 'neutral'} size="md" />}
          </div>
          <h1 className="text-xl font-semibold">{event.title}</h1>
          <div className="flex items-center gap-3 text-xs text-muted-foreground flex-wrap">
            {speaker && <span className="font-medium text-foreground">{speaker.name}</span>}
            {speaker && <span>{speaker.role}, {speaker.institution}</span>}
            <span className="font-mono">{event.item_date}</span>
          </div>
          {!event.is_statistical && <ScoreProvenanceBadges item={event} />}
        </div>
        {event.url && (
          <a href={event.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-xs text-primary hover:underline flex-shrink-0">
            Source <ExternalLink className="w-3 h-3" />
          </a>
        )}
      </div>

      <div className="grid lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 space-y-4">
          <div className="rounded-lg border border-border bg-card p-4 space-y-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Score</h3>
            <StanceGauge value={event.net_score} label="Hawkish / dovish" size="md" />
            {event.is_statistical ? (
              <div className="grid grid-cols-2 gap-3">
                <MetricCard label={event.stat_metric || 'Metric'} value={event.stat_value != null ? String(event.stat_value) : '—'} />
                <MetricCard label="Weight" value={String(event.stat_weight ?? '—')} />
              </div>
            ) : dims.length > 0 && (
              <div className="grid grid-cols-3 gap-3">
                {dims.map(k => <MetricCard key={k} label={k.replace(/_/g, ' ')} value={fmt(pd[k])} />)}
              </div>
            )}
            {frozen?.decision && (
              <p className="text-xs text-muted-foreground">
                Rate decision read from the text: {frozen.decision.direction > 0 ? `raise ${frozen.decision.bp}bp` : frozen.decision.direction < 0 ? `cut ${frozen.decision.bp}bp` : 'hold'}
                {' '}(base {fmt(frozen.decision.base)}, words {fmt(frozen.decision.words_score)} over {frozen.decision.words_n} sentences)
              </p>
            )}
          </div>

          {frozen?.evidence && (
            <div className="rounded-lg border border-border bg-card p-4 space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Evidence (frozen scorer)</h3>
              {(frozen.evidence.hawkish ?? []).slice(0, 3).map(s => <p key={'h' + s} className="text-sm border-l-2 border-signal-hawkish pl-3">{s}</p>)}
              {(frozen.evidence.dovish ?? []).slice(0, 3).map(s => <p key={'d' + s} className="text-sm border-l-2 border-signal-dovish pl-3">{s}</p>)}
              <p className="text-[10px] text-muted-foreground">
                {frozen.n_sentences ?? '—'} policy sentences scored{frozen.versions?.bundle_sha ? ` · bundle ${frozen.versions.bundle_sha}` : ''}
              </p>
            </div>
          )}
          {!frozen && (event.reasons?.length ?? 0) > 0 && (
            <div className="rounded-lg border border-border bg-card p-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">Scoring notes</h3>
              {(event.reasons ?? []).slice(0, 4).map(r => <p key={r} className="text-xs text-muted-foreground">{r.replace(/^ai:/, '')}</p>)}
            </div>
          )}
        </div>

        <div className="space-y-4">
          <div className="rounded-lg border border-border bg-card p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-3">Details</h3>
            <div className="space-y-2 text-xs">
              {[
                ['Document tier', tier ? `${tier} · ${TIER_LABEL[tier]}` : 'Statistical'],
                ['Words', event.word_count ? String(event.word_count) : '—'],
                ['Next meeting', nextMeeting?.date ?? '—'],
                ['Days to meeting', daysTo != null ? String(daysTo) : '—'],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-2"><span className="text-muted-foreground">{k}</span><span className="font-mono text-right">{v}</span></div>
              ))}
            </div>
          </div>
          {[[speaker ? `By ${speaker.name}` : null, bySpeaker], ['Same meeting cycle', sameCycle]].map(([title, list]) =>
            title && (list as SentimentItem[]).length > 0 ? (
              <div key={title as string} className="rounded-lg border border-border bg-card p-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-3">{title as string}</h3>
                <div className="space-y-2">
                  {(list as SentimentItem[]).map(e => (
                    <Link key={e.id} to={`/events/${e.id}`} className="block text-xs text-foreground hover:text-primary transition-colors truncate">
                      <span className="text-muted-foreground font-mono mr-1.5">{e.item_date.slice(5)}</span>{e.title}
                    </Link>
                  ))}
                </div>
              </div>
            ) : null)}
        </div>
      </div>
    </div>
  );
};

export default EventDetail;
