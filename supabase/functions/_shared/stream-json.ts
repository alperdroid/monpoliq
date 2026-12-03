/** JSON whitespace keeps the gateway connection active while external work completes.
 * No deadline is imposed on the analysis. Errors remain structured JSON for clients.
 */
export function streamJsonResponse(
  work: () => Promise<Response>,
  headers: HeadersInit,
): Response {
  const encoder = new TextEncoder();
  let timer: ReturnType<typeof setInterval> | undefined;
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode('\n'));
      timer = setInterval(() => controller.enqueue(encoder.encode('\n')), 10_000);
      void (async () => {
        try {
          const response = await work();
          const body = await response.text();
          if (!cancelled) controller.enqueue(encoder.encode(body));
        } catch {
          if (!cancelled) controller.enqueue(encoder.encode(JSON.stringify({
            unavailable: true, error: 'Market view is temporarily unavailable. Please try again.',
          })));
        } finally {
          clearInterval(timer);
          if (!cancelled) controller.close();
        }
      })();
    },
    cancel() {
      cancelled = true;
      clearInterval(timer);
    },
  });
  return new Response(stream, {
    headers: { ...Object.fromEntries(new Headers(headers)), 'Content-Type': 'application/json', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' },
  });
}