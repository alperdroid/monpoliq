// Run: deno run --allow-env supabase/functions/_shared/tests/ai_test.ts   (no network: fetch is mocked)
import { aiToolCall, aiChatCompletions, toGeminiOpenAiBody, AIUnavailable } from '../ai.ts';

let pass = 0, total = 0;
const check = (name: string, ok: boolean) => { total++; pass += +ok; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`); };
const tool = { name: 't', description: 'd', input_schema: { type: 'object', properties: { a: { type: 'number' } } } };
const calls: { url: string; body: any; headers: any }[] = [];
const mock = (responses: Response[]) => {
  calls.length = 0;
  globalThis.fetch = (async (url: any, init: any) => { calls.push({ url: String(url), body: JSON.parse(init.body), headers: init.headers }); return responses.shift()!; }) as any;
};
const j = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s });
const gem = (text: string, grounding?: unknown) => j({ candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP', groundingMetadata: grounding }] });
const quiet = console.log; console.error = () => {};

console.log = () => {};
Deno.env.set('GEMINI_API_KEY', 'k'); Deno.env.delete('GEMINI_MODEL');
mock([gem('{"a":1}', { webSearchQueries: ['fedwatch'], groundingChunks: [{ web: { uri: 'https://x', title: 'X' } }] })]);
let r = await aiToolCall<any>({ system: 's', user: 'u', tool, webSearch: true });
const r1 = r.input.a === 1 && r.grounded && r.sources[0].url === 'https://x' && !!calls[0].body.tools[0].google_search && calls[0].url.includes('gemini-3-flash-preview');

mock([j({ error: 'bad' }, 400), gem('```json\n{"a":2}\n```')]);
r = await aiToolCall<any>({ system: 's', user: 'u', tool });
const r2 = r.input.a === 2 && !calls[1].body.generationConfig.responseJsonSchema && !r.grounded;

mock([j({}, 429)]);
let r3 = false; try { await aiToolCall({ system: 's', user: 'u', tool }); } catch (e) { r3 = e instanceof AIUnavailable && e.rateLimited; }

mock([j({}, 404), gem('{"a":3}')]);
r = await aiToolCall<any>({ system: 's', user: 'u', tool });
const r4 = r.input.a === 3 && calls[1].url.includes('gemini-2.5-flash');

// OpenAI-style shim
const body = { model: 'google/gemini-2.5-flash', messages: [{ role: 'user', content: 'hi' }],
  tools: [{ type: 'function', function: { name: 'f', parameters: {} } }], tool_choice: { type: 'function', function: { name: 'f' } }, stream: true };
mock([j({ choices: [] })]);
await aiChatCompletions(body);
const r5 = calls[0].url.endsWith('/v1beta/openai/chat/completions') && calls[0].body.model === 'gemini-3-flash-preview'
  && calls[0].body.tool_choice === 'required' && calls[0].body.stream === true && calls[0].headers.Authorization === 'Bearer k';
mock([j({}, 404), j({ choices: [] })]);
const resp = await aiChatCompletions(body);
const r6 = resp.status === 200 && calls[1].body.model === 'gemini-2.5-flash';

Deno.env.delete('GEMINI_API_KEY'); Deno.env.set('LOVABLE_API_KEY', 'l');
mock([j({ choices: [{ message: { tool_calls: [{ function: { arguments: '{"a":4}' } }] } }] })]);
r = await aiToolCall<any>({ system: 's', user: 'u', tool, webSearch: true });
const r7 = r.input.a === 4 && !r.grounded && r.provider === 'lovable';
mock([j({ choices: [] })]);
await aiChatCompletions(body);
const r8 = calls[0].url.includes('ai.gateway.lovable.dev') && calls[0].body.model === 'google/gemini-2.5-flash' && typeof calls[0].body.tool_choice === 'object';
mock([j({}, 402)]);
let r9 = false; try { await aiToolCall({ system: 's', user: 'u', tool }); } catch (e) { r9 = e instanceof AIUnavailable && /credits/.test(e.message); }
console.log = quiet;

check('Gemini API: JSON answer + grounding sources', r1);
check('Gemini API: schema rejected → retried without, fenced JSON parsed', r2);
check('Gemini API: 429 → AIUnavailable (rate limited)', r3);
check('Gemini API: unknown model → fallback model', r4);
check('shim: Gemini OpenAI endpoint, model id mapped, forced tool → required, stream kept', r5);
check('shim: unknown model → fallback model', r6);
check('no Gemini key: Lovable gateway, not grounded', r7);
check('shim without Gemini key: Lovable gateway, body unchanged', r8);
check('402 → credits message', r9);
check('toGeminiOpenAiBody keeps tool_choice strings', toGeminiOpenAiBody({ tool_choice: 'auto' }, 'm').tool_choice === 'auto');

console.log(`${pass}/${total} passed`); if (pass !== total) Deno.exit(1);
