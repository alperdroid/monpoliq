// ─────────────────────────────────────────────────────────────────────────────
// Recorded month-end calls of the frozen edge model (src/lib/edge-horizon.ts): read from analysis_cache
// ('edge-call'), written once through sentiment-analysis mode 'record-edge-calls' (admin; the backend never
// overwrites a stored call). Recording happens when an admin opens a page that shows the edge, for any month
// end since EDGE_MODEL.firstCall that is not stored yet.
// ─────────────────────────────────────────────────────────────────────────────

import { supabase } from '@/integrations/supabase/client';
import type { EdgeCallRecord } from '@/lib/edge-horizon';

export async function fetchRecordedCalls(): Promise<EdgeCallRecord[]> {
  const { data, error } = await supabase.from('analysis_cache').select('bank,data_hash,result,created_at')
    .eq('analysis_type', 'edge-call').order('created_at', { ascending: true }).limit(1000);
  if (error) throw error;
  return (data ?? []).map(r => ({ ...(r.result as unknown as EdgeCallRecord), recordedAt: r.created_at }));
}

/** Whether this session may record (an admin, on a deployment that knows the mode). */
export async function canRecordCalls(): Promise<boolean> {
  try {
    const { data, error } = await supabase.functions.invoke('sentiment-analysis', { body: { mode: 'text-signals-access' } });
    return !error && data?.can_recompute === true && Array.isArray(data?.modes) && data.modes.includes('record-edge-calls');
  } catch { return false; }
}

export interface RecordResult { recorded: string[]; already_recorded: string[]; refused: { call: string; error: string }[] }

export async function recordCalls(calls: EdgeCallRecord[]): Promise<RecordResult> {
  const { data, error } = await supabase.functions.invoke('sentiment-analysis', { body: { mode: 'record-edge-calls', calls } });
  if (error || data?.error) throw new Error(String(data?.error || error?.message));
  return data as RecordResult;
}
