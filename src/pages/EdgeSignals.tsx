import { useQuery } from '@tanstack/react-query';
import { Skeleton } from '@/components/ui/skeleton';
import { getCachedSentimentItems } from '@/lib/api/sentiment';
import { iso, type Item } from '@/lib/edge-signals';
import { SwingVoterPanel } from '@/components/edge/SwingVoterPanel';
import { LastWordPanel } from '@/components/edge/LastWordPanel';
import { ElasticityPanel } from '@/components/edge/ElasticityPanel';
import { DataChangePanel } from '@/components/edge/DataChangePanel';
import { TextSignalsPanel, fetchTextSignals } from '@/components/edge/TextSignalsPanel';

const EdgeSignals = () => {
  const today = iso(new Date());
  const { data: allItems = [], isLoading } = useQuery({ queryKey: ['all-sentiment-items'], queryFn: () => getCachedSentimentItems() });
  const items = allItems as unknown as Item[];
  const { data: textSignals } = useQuery({ queryKey: ['text-signals'], queryFn: fetchTextSignals, staleTime: 1000 * 60 * 30 });
  const lastFed = textSignals?.statements.filter(s => s.bank === 'FED').sort((a, b) => b.meeting.localeCompare(a.meeting))[0];
  const fedDissent = lastFed?.vote ? { meeting: lastFed.meeting, dissenters: lastFed.vote.dissenters, preferred: lastFed.vote.preferred } : null;

  return (
    <div className="space-y-4 animate-slide-in">
      <div>
        <h1 className="text-lg font-semibold">Edge Signals</h1>
        <p className="text-xs text-muted-foreground">
          Signals about the vote, the timing and the change in tone rather than its level, built on the frozen scores, the verified
          committee roster and the meeting calendar. Each panel shows its own track record where one exists.
        </p>
      </div>

      {isLoading ? <Skeleton className="h-64 w-full" /> : (
        <>
          <div className="grid lg:grid-cols-2 gap-4">
            <SwingVoterPanel items={items} asOf={today} fedDissent={fedDissent} />
            <LastWordPanel items={items} asOf={today} />
          </div>
          <TextSignalsPanel />
          <ElasticityPanel items={items} asOf={today} />
          <DataChangePanel items={items} asOf={today} />
        </>
      )}
    </div>
  );
};

export default EdgeSignals;
