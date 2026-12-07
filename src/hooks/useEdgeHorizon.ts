import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { bankEdge, monthEndCall, callMonths, scoreRecorded, EDGE_MODEL, type BankEdge, type EdgeRates, type EdgeCallRecord, type RecordedOutcome, type Horizon, type Median } from '@/lib/edge-horizon';
import { edgeV2, monthEndCallV2, EDGE_V2, type V2View } from '@/lib/edge-v2';
import { edgeV3, monthEndCallV3, boardMedianV3, EDGE_V3 } from '@/lib/edge-v3';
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
 * The voters' median needs the other rate-setters' history (Admin → history): the euro-area governors (source BIS
 * archive) and the Reserve Bank presidents (source FRASER). Without it the recorded voters' variant would be fitted
 * on a history with almost none of them, so recording waits; returns what is still missing, or null.
 */
export function votersHistoryMissing(items: Item[]): string | null {
  const before2025 = (bank: string, source: string) =>
    items.filter(i => i.bank === bank && (i as { source?: string }).source === source && i.item_date < '2025-01-01').length;
  const missing = [
    before2025('ECB', 'Member Speech (BIS)') < 100 ? 'the governors’ history (Admin → history, ECB, source BIS archive)' : null,
    before2025('FED', 'Member Speech (FRASER)') < 100 ? 'the Reserve Bank presidents’ history (Admin → history, Fed, source FRASER)' : null,
  ].filter(Boolean);
  return missing.length ? `${missing.join(' and ')} ${missing.length > 1 ? 'are' : 'is'} not loaded yet` : null;
}

export interface EdgeData {
  /** The frozen edge-v1 (market benchmark and its record). */
  v1: Record<'FED' | 'ECB', BankEdge>;
  /** edge-v2: the best of every variant tested (src/lib/edge-v2.ts); recorded beside v3. */
  v2: Record<'FED' | 'ECB', Record<Horizon, V2View>>;
  /** edge-v3, the model shown: v2 with the Board's tone from monetary-policy communications only (src/lib/edge-v3.ts). */
  v3: Record<'FED' | 'ECB', Record<Horizon, V2View>>;
  /** v3's Board median tone today. */
  board3: Record<'FED' | 'ECB', Median>;
}

/** Both banks' 3- and 6-month edge signals, computed once per data load. */
export function useEdgeHorizon(items: Item[] | undefined) {
  const market = useMarketHistory();
  const rates = edgeRates(market.data);
  const today = new Date().toISOString().slice(0, 10);
  const q = useQuery({
    queryKey: ['edge-horizon', items?.length ?? 0, items?.[0]?.item_date ?? '', rates ? rates.fed['6M'].length + rates.fed['3M'].length + rates.ecb.EUR6M.length : 0, today],
    enabled: !!items?.length && !!rates,
    queryFn: (): EdgeData => {
      const v1 = { FED: bankEdge(items!, 'FED', rates!, today), ECB: bankEdge(items!, 'ECB', rates!, today) };
      return { v1, v2: edgeV2(items!, rates!, today, v1), v3: edgeV3(items!, rates!, today, v1),
        board3: { FED: boardMedianV3(items!, 'FED', today), ECB: boardMedianV3(items!, 'ECB', today) } };
    },
    staleTime: Infinity,
  });
  // calls are recorded only from the backend's series (FRED / ECB Data Portal), not the browser's fallback reads
  const fromBackend = !!market.data && !market.data.direct?.edge && !market.data.direct?.short6m;
  const recorded = useRecordedEdgeCalls(items, rates, fromBackend, today);
  return { ...q, isLoading: q.isLoading || market.isLoading || (!!items?.length && !!rates && q.isPending), unavailable: !market.isLoading && !rates, recorded };
}

export interface RecordedView {
  /** edge-v1's stored calls (market, Board median, voters' median) and how they scored. */
  calls: EdgeCallRecord[];
  outcomes: RecordedOutcome[];
  /** edge-v2's and edge-v3's stored calls (market and model) and how they scored. */
  v2: { calls: EdgeCallRecord[]; outcomes: RecordedOutcome[] };
  v3: { calls: EdgeCallRecord[]; outcomes: RecordedOutcome[] };
  /** Month ends not stored yet for either version, per bank. */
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
  const callsV2 = (stored.data ?? []).filter(c => c.version === EDGE_V2.version);
  const callsV3 = (stored.data ?? []).filter(c => c.version === EDGE_V3.version);
  const keys = (cs: EdgeCallRecord[]) => new Set(cs.map(c => `${c.bank}:${c.asOf}`));
  const have = keys(calls), haveV2 = keys(callsV2), haveV3 = keys(callsV3);
  // v2 and v3 are recorded from the same month end as v1 (their firstCall = EDGE_MODEL.firstCall)
  const missing = callMonths(today).flatMap(asOf => (['FED', 'ECB'] as const)
    .filter(b => [have, haveV2, haveV3].some(h => !h.has(`${b}:${asOf}`))).map(bank => ({ bank, asOf })));
  const admin = useQuery({ queryKey: ['edge-can-record'], queryFn: canRecordCalls, enabled: stored.isSuccess && missing.length > 0, staleTime: Infinity });
  const historyMissing = items?.length ? votersHistoryMissing(items) : 'communications not loaded';
  const historyReady = !historyMissing;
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
        const records = todo.flatMap(m => {
          const v1 = monthEndCall(items, m.bank, rates, m.asOf);
          return [
            ...(have.has(`${m.bank}:${m.asOf}`) ? [] : [v1]),
            ...(haveV2.has(`${m.bank}:${m.asOf}`) ? [] : [monthEndCallV2(items, m.bank, rates, m.asOf, v1)]),
            ...(haveV3.has(`${m.bank}:${m.asOf}`) ? [] : [monthEndCallV3(items, m.bank, rates, m.asOf, v1)]),
          ];
        });
        const out = await recordCalls(records);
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
    v2: { calls: callsV2, outcomes: scoreRecorded(callsV2, today) },
    v3: { calls: callsV3, outcomes: scoreRecorded(callsV3, today) },
    missing,
    waiting: !missing.length ? null
      : historyMissing ? historyMissing
      : rates && !fromBackend ? 'market rates are coming from the browser’s fallback, not the backend: redeploy the edge functions'
      : null,
    error,
  };
}
