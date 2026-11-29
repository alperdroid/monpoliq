import { supabase } from '@/integrations/supabase/client';

/** UI availability only; the write request always rechecks permission on the server. */
export async function canRecomputeTextSignals(signedIn: boolean): Promise<boolean> {
  if (!signedIn) return false;
  try {
    const { data, error } = await supabase.functions.invoke('sentiment-analysis', {
      body: { mode: 'text-signals-access' },
    });
    return !error && data?.can_recompute === true;
  } catch {
    return false;
  }
}

export async function recomputeTextSignals(): Promise<{ ok: boolean; denied: boolean; message: string }> {
  try {
    const { data, error } = await supabase.functions.invoke('sentiment-analysis', {
      body: { mode: 'text-signals' },
    });
    if (error || data?.error) {
      const denied = error?.context?.status === 403 || error?.context?.status === 401
        || String(data?.error ?? '').includes('admin only');
      return {
        ok: false, denied,
        message: denied
          ? 'Recompute requires an authorized administrator account. Existing signals are unchanged.'
          : 'Could not update document signals. Existing signals are unchanged; please try again.',
      };
    }
    return { ok: true, denied: false, message: 'Updated.' };
  } catch {
    return { ok: false, denied: false, message: 'Could not update document signals. Existing signals are unchanged; please try again.' };
  }
}