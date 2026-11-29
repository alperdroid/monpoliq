import { beforeEach, describe, expect, it, vi } from 'vitest';
const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke } } }));
import { ensureBackendMode } from '@/lib/api/backend-modes';

describe('backend mode check before an Admin action', () => {
  beforeEach(() => { invoke.mockReset(); });

  it('passes when the deployment lists the mode', async () => {
    invoke.mockResolvedValueOnce({ data: { can_recompute: true, modes: ['scrape', 'restore-stat-levels'] }, error: null });
    await expect(ensureBackendMode('restore-stat-levels')).resolves.toBeUndefined();
    expect(invoke).toHaveBeenCalledWith('sentiment-analysis', { body: { mode: 'text-signals-access' } });
  });

  it('stops when the deployment is older (no modes listed) or lacks the mode', async () => {
    invoke.mockResolvedValueOnce({ data: { can_recompute: true }, error: null });
    await expect(ensureBackendMode('restore-stat-levels')).rejects.toThrow(/Redeploy the edge functions/);
    invoke.mockResolvedValueOnce({ data: { modes: ['scrape'] }, error: null });
    await expect(ensureBackendMode('backfill-fed-history')).rejects.toThrow(/Nothing was run/);
  });

  it('stops when the check itself fails', async () => {
    invoke.mockRejectedValueOnce(new Error('network'));
    await expect(ensureBackendMode('restore-stat-levels')).rejects.toThrow(/older than this page/);
    expect(invoke).toHaveBeenCalledTimes(1);
  });
});
