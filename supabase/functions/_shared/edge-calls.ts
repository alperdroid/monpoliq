// ─────────────────────────────────────────────────────────────────────────────
// Recorded month-end calls of the frozen edge model (src/lib/edge-horizon.ts EDGE_MODEL, monthEndCall).
// The app computes a month end's call and an admin's session sends it (sentiment-analysis mode
// 'record-edge-calls'); it is stored once in analysis_cache ('edge-call', bank, "<version>:<asOf>") and
// never overwritten: the live, out-of-sample record of a signal picked from many tries. The database
// timestamps each row, so a call stored late shows as late.
// ─────────────────────────────────────────────────────────────────────────────

export const EDGE_CALL_TYPE = 'edge-call';
/** First month end recorded live (EDGE_MODEL.firstCall): nothing earlier is accepted. */
export const EDGE_FIRST_CALL = '2026-11-30';
// v1: market, board, voters; edge-v2: market, model
const VARIANTS = ['market', 'board', 'voters', 'model'] as const;
const HORIZONS = ['3', '6'] as const;

export interface EdgeCallRow { analysis_type: string; bank: 'FED' | 'ECB'; data_hash: string; result: Record<string, unknown> }

const isMonthEnd = (d: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const t = new Date(d + 'T00:00:00Z');
  return !isNaN(t.getTime()) && new Date(t.getTime() + 86400000).getUTCDate() === 1;
};
const num = (x: unknown) => typeof x === 'number' && Number.isFinite(x);
const prob = (x: unknown) => num(x) && (x as number) >= 0 && (x as number) <= 1;

/** The row to store, or why the call is refused. */
export function edgeCallRow(call: unknown, today: string): { row: EdgeCallRow } | { error: string } {
  const c = call as Record<string, any>;
  if (!c || typeof c !== 'object') return { error: 'not an object' };
  if (typeof c.version !== 'string' || !/^edge-v\d+$/.test(c.version)) return { error: 'version must look like edge-v1' };
  if (c.bank !== 'FED' && c.bank !== 'ECB') return { error: 'bank must be FED or ECB' };
  if (typeof c.asOf !== 'string' || !isMonthEnd(c.asOf)) return { error: 'asOf must be a month end (YYYY-MM-DD)' };
  if (c.asOf < EDGE_FIRST_CALL) return { error: `calls are recorded from ${EDGE_FIRST_CALL}` };
  if (c.asOf >= today) return { error: 'asOf must be a past month end' };
  if (!c.calls || typeof c.calls !== 'object') return { error: 'calls missing' };
  for (const h of HORIZONS) for (const v of VARIANTS) {
    const x = c.calls[h]?.[v];
    if (x == null) continue;   // not enough history to fit
    if (!num(x.expectedBp) || !x.probs || !['hike', 'hold', 'cut'].every(k => prob(x.probs[k]))) {
      return { error: `calls.${h}.${v} must have probs (hike/hold/cut in 0–1) and expectedBp` };
    }
  }
  if (JSON.stringify(c).length > 20000) return { error: 'call too large' };
  const { recordedAt: _ignored, ...result } = c;
  return { row: { analysis_type: EDGE_CALL_TYPE, bank: c.bank, data_hash: `${c.version}:${c.asOf}`, result } };
}
