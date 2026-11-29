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
