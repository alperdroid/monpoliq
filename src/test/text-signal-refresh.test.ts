import { beforeEach, describe, expect, it, vi } from 'vitest';
const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke } } }));
import { canRecomputeTextSignals, recomputeTextSignals } from '@/lib/api/text-signal-refresh';

describe('document signal refresh access and failures', () => {
  beforeEach(() => { invoke.mockReset(); });

  it('does not request administrator access when signed out', async () => {
    expect(await canRecomputeTextSignals(false)).toBe(false);
    expect(invoke).not.toHaveBeenCalled();
  });

  it('requires an affirmative server response before offering recompute', async () => {
    invoke.mockResolvedValueOnce({ data: { can_recompute: false }, error: null });
    expect(await canRecomputeTextSignals(true)).toBe(false);
    invoke.mockResolvedValueOnce({ data: { can_recompute: true }, error: null });
    expect(await canRecomputeTextSignals(true)).toBe(true);
    expect(invoke).toHaveBeenCalledWith('sentiment-analysis', { body: { mode: 'text-signals-access' } });
  });

  it('fails closed when the access check cannot complete', async () => {
    invoke.mockRejectedValue(new Error('network failure'));
    expect(await canRecomputeTextSignals(true)).toBe(false);
  });

  it('turns the reported 403 into a denied result rather than a rejected promise', async () => {
    invoke.mockResolvedValue({ data: null, error: { context: { status: 403 } } });
    expect(await recomputeTextSignals()).toMatchObject({ ok: false, denied: true });
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  it('handles network failure without claiming a successful refresh', async () => {
    invoke.mockRejectedValue(new Error('network failure'));
    expect(await recomputeTextSignals()).toMatchObject({ ok: false, denied: false });
  });

  it('reports a completed authorized refresh', async () => {
    invoke.mockResolvedValue({ data: { mode: 'text-signals', result: {} }, error: null });
    expect(await recomputeTextSignals()).toMatchObject({ ok: true, denied: false });
  });
});