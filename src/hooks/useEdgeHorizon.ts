import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { bankEdge, monthEndCall, callMonths, scoreRecorded, EDGE_MODEL, type BankEdge, type EdgeRates, type EdgeCallRecord, type RecordedOutcome } from '@/lib/edge-horizon';
import { useMarketHistory, type MarketHistory } from '@/lib/api/market-history';
import { fetchRecordedCalls, canRecordCalls, recordCalls } from '@/lib/api/edge-calls';
import type { Item } from '@/lib/edge-signals';

/** The series the edge signals read, from the market history (backend or the direct fallback); null when any is missing. */
export function edgeRates(mh: MarketHistory | null | undefined): EdgeRates | null {
  const f = mh?.edge?.FED, e = mh?.edge?.ECB, s = mh?.short6m;
  if (!f || !e || !s?.FED?.length || !s?.ECB?.length) return null;
  if (![f['3M'], f['1Y'], f['2Y'], e['3M'], e['1Y'], e['2Y'], e.EUR6M, e.EUR1Y].every(x => x?.length)) return null;
  return {
    fed: { '3M': f['3M'], '6M': s.FED, '1Y': f['1Y'], '2Y': f['2Y'] },
    ecb: { '3M': e['3M'], '6M': s.ECB, '1Y': e['1Y'], '2Y': e['2Y'], EUR6M: e.EUR6M, EUR1Y: e.EUR1Y },
  };
}

/**
 * The voters' median needs the governors' history (BIS archive, Admin → history, source BIS): without it the
 * recorded voters' variant would be fitted on a history with almost no governors. Recording waits for it.
 */
export function governorsHistoryLoaded(items: Item[]): boolean {
  return items.filter(i => i.bank === 'ECB' && (i as { source?: string }).source === 'Member Speech (BIS)' && i.item_date < '2025-01-01').length >= 100;
}

/** Both banks' 3- and 6-month edge signals, computed once per data load. */
export function useEdgeHorizon(items: Item[] | undefined) {
  const market = useMarketHistory();
  const rates = edgeRates(market.data);
  const today = new Date().toISOString().slice(0, 10);
  const q = useQuery({
    queryKey: ['edge-horizon', items?.length ?? 0, items?.[0]?.item_date ?? '', rates ? rates.fed['6M'].length + rates.fed['3M'].length + rates.ecb.EUR6M.length : 0, today],
    enabled: !!items?.length && !!rates,
    queryFn: (): Record<'FED' | 'ECB', BankEdge> => ({ FED: bankEdge(items!, 'FED', rates!, today), ECB: bankEdge(items!, 'ECB', rates!, today) }),
    staleTime: Infinity,
  });
  // calls are recorded only from the backend's series (FRED / ECB Data Portal), not the browser's fallback reads
  const fromBackend = !!market.data && !market.data.direct?.edge && !market.data.direct?.short6m;
  const recorded = useRecordedEdgeCalls(items, rates, fromBackend, today);
  return { ...q, isLoading: q.isLoading || market.isLoading || (!!items?.length && !!rates && q.isPending), unavailable: !market.isLoading && !rates, recorded };
}

export interface RecordedView {
  calls: EdgeCallRecord[];
  outcomes: RecordedOutcome[];
  /** Month ends not stored yet, per bank. */
  missing: { bank: 'FED' | 'ECB'; asOf: string }[];
  /** Why recording is waiting, if it is. */
  waiting: string | null;
  error: string | null;
}

/** The recorded calls, scored as their outcomes come in; an admin's visit records the month ends still missing. */
function useRecordedEdgeCalls(items: Item[] | undefined, rates: EdgeRates | null, fromBackend: boolean, today: string): RecordedView {
  const qc = useQueryClient();
  const stored = useQuery({ queryKey: ['edge-calls'], queryFn: fetchRecordedCalls, staleTime: 1000 * 60 * 10 });
  const calls = (stored.data ?? []).filter(c => c.version === EDGE_MODEL.version);
  const have = new Set(calls.map(c => `${c.bank}:${c.asOf}`));
  const missing = callMonths(today).flatMap(asOf => (['FED', 'ECB'] as const).filter(b => !have.has(`${b}:${asOf}`)).map(bank => ({ bank, asOf })));
  const admin = useQuery({ queryKey: ['edge-can-record'], queryFn: canRecordCalls, enabled: stored.isSuccess && missing.length > 0, staleTime: Infinity });
  const historyReady = !!items?.length && governorsHistoryLoaded(items);
  const tried = useRef(new Set<string>());
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!admin.data || !items?.length || !rates || !fromBackend || !historyReady || !missing.length) return;
    const todo = missing.filter(m => !tried.current.has(`${m.bank}:${m.asOf}`));
    if (!todo.length) return;
    // computed only from data dated on or before each month end (monthEndCall), then stored once
    const run = async () => {
      todo.forEach(m => tried.current.add(`${m.bank}:${m.asOf}`));
      try {
        const out = await recordCalls(todo.map(m => monthEndCall(items, m.bank, rates, m.asOf)));
        setError(out.refused.length ? out.refused.map(r => `${r.call}: ${r.error}`).join('; ') : null);
      } catch (e) {
        setError(String((e as Error).message || e));
      }
      qc.invalidateQueries({ queryKey: ['edge-calls'] });
    };
    // let the page paint first: an ECB call takes a few seconds
    const t = setTimeout(run, 1500);
    return () => clearTimeout(t);
  }, [admin.data, items, rates, fromBackend, historyReady, missing.length]);  // eslint-disable-line react-hooks/exhaustive-deps
  return {
    calls,
    outcomes: scoreRecorded(calls, today),
    missing,
    waiting: !missing.length ? null
      : !historyReady ? 'the governors’ history (Admin → history, source BIS archive) is not loaded yet'
      : rates && !fromBackend ? 'market rates are coming from the browser’s fallback, not the backend: redeploy the edge functions'
      : null,
    error,
  };
}
