import { afterEach, describe, expect, it, vi } from 'vitest';
import { streamJsonResponse } from '../../supabase/functions/_shared/stream-json';

afterEach(() => vi.useRealTimers());

describe('prediction streaming', () => {
  it('keeps a request active beyond the 150-second idle limit and preserves the result', async () => {
    vi.useFakeTimers();
    let finish: (response: Response) => void = () => {};
    const work = new Promise<Response>(resolve => { finish = resolve; });
    const response = streamJsonResponse(() => work, { 'Access-Control-Allow-Origin': '*' });
    const reader = response.body?.getReader();
    if (!reader) throw new Error('Missing stream');
    const decoder = new TextDecoder();
    let text = decoder.decode((await reader.read()).value);
    for (let elapsed = 10; elapsed <= 160; elapsed += 10) {
      await vi.advanceTimersByTimeAsync(10_000);
      const chunk = await reader.read();
      expect(chunk.done).toBe(false);
      expect(decoder.decode(chunk.value)).toBe('\n');
      text += decoder.decode(chunk.value);
    }
    finish(Response.json({ eurusd: { direction: 'bullish' }, generated_at: '2026-12-03' }));
    text += decoder.decode((await reader.read()).value);
    expect(JSON.parse(text)).toEqual({ eurusd: { direction: 'bullish' }, generated_at: '2026-12-03' });
    expect((await reader.read()).done).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('delivers an unavailable response when work fails', async () => {
    const response = streamJsonResponse(async () => { throw new Error('upstream failed'); }, {});
    expect(await response.json()).toMatchObject({ unavailable: true });
  });

  it('preserves structured errors and CORS headers', async () => {
    const response = streamJsonResponse(async () => Response.json({ error: 'Missing prediction' }, { status: 500 }), { 'Access-Control-Allow-Origin': '*' });
    expect(await response.json()).toEqual({ error: 'Missing prediction' });
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
  });

  it('stops heartbeats when the reader disconnects without aborting the analysis', async () => {
    vi.useFakeTimers();
    let finish: (response: Response) => void = () => {};
    const response = streamJsonResponse(() => new Promise(resolve => { finish = resolve; }), {});
    await response.body?.cancel();
    expect(vi.getTimerCount()).toBe(0);
    finish(Response.json({ ok: true }));
    await vi.advanceTimersByTimeAsync(20_000);
    expect(vi.getTimerCount()).toBe(0);
  });
});