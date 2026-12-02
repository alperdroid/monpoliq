import { supabase } from '@/integrations/supabase/client';

/**
 * Checks that the deployed sentiment-analysis knows `mode` before the app sends it. Deployments older
 * than the mode guard ran a full scrape for any mode they did not know, so a new Admin button used
 * before the edge functions were redeployed rewrote data. The read-only 'text-signals-access' mode
 * (known to every recent deployment) reports the modes; a deployment that does not list them is older.
 */
export async function ensureBackendMode(mode: string): Promise<void> {
  let modes: unknown = null;
  try {
    const { data, error } = await supabase.functions.invoke('sentiment-analysis', { body: { mode: 'text-signals-access' } });
    if (!error) modes = data?.modes;
  } catch { /* treated as unknown below */ }
  if (!Array.isArray(modes) || !modes.includes(mode)) {
    throw new Error(`The deployed backend does not have "${mode}" yet (it is older than this page). Redeploy the edge functions, then try again. Nothing was run.`);
  }
}

/**
 * The edge function's own message for a failed call. supabase-js reports any non-2xx answer only as "Edge Function
 * returned a non-2xx status code"; the function's body (its { error }) and the HTTP status say what went wrong.
 */
export async function functionError(error: unknown, data?: { error?: unknown } | null): Promise<string> {
  if (data?.error) return String(data.error);
  const ctx = (error as { context?: unknown } | null)?.context;
  if (ctx instanceof Response) {
    let body = '';
    try { body = await ctx.clone().text(); } catch { /* no body */ }
    let msg = body;
    try { const j = JSON.parse(body); msg = String(j.error ?? j.message ?? j.msg ?? body); } catch { /* not JSON */ }
    if (ctx.status === 546 || /WORKER_LIMIT|resource limit/i.test(body)) {
      return `HTTP ${ctx.status}: the edge function ran out of its CPU or memory allowance${msg ? ` (${msg.slice(0, 200)})` : ''}`;
    }
    if (ctx.status === 504 || ctx.status === 408) return `HTTP ${ctx.status}: the edge function timed out`;
    return `HTTP ${ctx.status}${msg ? `: ${msg.slice(0, 300)}` : ''}`;
  }
  return String((error as Error | null)?.message ?? error ?? 'unknown error');
}
