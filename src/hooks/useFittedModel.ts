import { useQuery } from '@tanstack/react-query';
import { CENTRAL_BANK_MEETINGS } from '@/data/meeting-schedule';
import { meetingFeatures, leaveOneOut, fitDecisionModel, predictDecision, type Evaluation } from '@/lib/empirical-model';
import type { Probs } from '@/lib/track-record';
import type { Item } from '@/lib/edge-signals';
import type { SentimentItem } from '@/lib/api/sentiment';

export interface NextCall { bank: 'FED' | 'ECB'; date: string; probs: Probs }
export interface FittedOutlook { evaluation: Evaluation; next: NextCall[] }

/** Fit on every decided meeting, judge leave-one-out, and call each bank's next meeting (no AI). */
export function fittedOutlook(allItems: SentimentItem[], today = new Date().toISOString().slice(0, 10)): FittedOutlook {
  const items = allItems as unknown as Item[];
  const rows = CENTRAL_BANK_MEETINGS.filter(m => typeof m.bps === 'number').map(m => meetingFeatures(items, m.bank as 'FED' | 'ECB', m));
  const evaluation = leaveOneOut(rows, 1);
  const model = fitDecisionModel(rows, 1);
  const next = (['FED', 'ECB'] as const).flatMap(b => {
    const m = CENTRAL_BANK_MEETINGS.find(x => x.bank === b && x.date > today);
    return m ? [{ bank: b, date: m.date, probs: predictDecision(model, meetingFeatures(items, b, m).x) }] : [];
  });
  return { evaluation, next };
}

/** Cached across pages: the fit runs once per data load. */
export function useFittedModel(allItems: SentimentItem[] | undefined) {
  return useQuery({
    queryKey: ['fitted-outlook', allItems?.length ?? 0, allItems?.[0]?.item_date ?? ''],
    enabled: !!allItems?.length,
    queryFn: () => fittedOutlook(allItems!),
    staleTime: Infinity,
  });
}
