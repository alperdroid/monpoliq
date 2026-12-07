// Run: deno run --allow-read supabase/functions/_shared/tests/retag_test.ts
import { retagVerdict, classifyRelevance } from '../relevance-filter.ts';
import { KNOWN_MODES } from '../modes.ts';

let pass = 0, total = 0;
const check = (name: string, ok: boolean, detail = '') => { total++; pass += +ok; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ' | ' + detail : ''}`); };
const words = (s: string, n: number) => Array.from({ length: n }, () => s).join(' ');

const powell = retagVerdict({ title: 'Speech by Chair Powell on the economic outlook and monetary policy', source: 'fed_speech' }, null);
check('policy vocabulary in the title decides: policy, from the title', powell?.relevance === 'policy' && powell.by === 'title');
const appoint = retagVerdict({ title: 'ECB appoints three Directors General', source: 'ECB Press' }, null);
check('operational wording in the title decides: operational, from the title', appoint?.relevance === 'operational' && appoint.by === 'title');
const bowman = { title: 'Bowman, Capital Rules for the Real Economy', source: 'Fed Speech' };
check('otherwise the text is needed: null without it', retagVerdict(bowman, null) === null);
check('a text too short to judge is not used', retagVerdict(bowman, words('bank capital and credit', 20)) === null);
const macro = retagVerdict(bowman, words('Bank capital requirements shape credit to households and firms.', 40));
check('text on credit and capital, no policy vocabulary: macro-adjacent, from the text', macro?.relevance === 'macro-adjacent' && macro.by === 'text');
const pol = retagVerdict(bowman, words('Inflation remains above our goal and the labor market is solid.', 40));
check('text on inflation: policy, from the text', pol?.relevance === 'policy' && pol.by === 'text');
const none = retagVerdict({ title: 'Remarks at the gala dinner', source: 'Fed Speech' }, words('Thank you all for coming this evening to celebrate.', 40));
check('no policy or economic content anywhere: operational, from the text', none?.relevance === 'operational' && none.by === 'text');
// the same verdict as at import whenever it is given
for (const [doc, text] of [[bowman, words('Inflation remains above our goal.', 60)], [{ title: 'ECB appoints three Directors General', source: 'ECB Press' }, null]] as const) {
  const v = retagVerdict(doc, text), imp = classifyRelevance({ ...doc, text: text ?? undefined });
  check(`same verdict as import: ${doc.title.slice(0, 30)}`, v?.relevance === imp.relevance);
}

const src = await Deno.readTextFile(new URL('../../sentiment-analysis/index.ts', import.meta.url));
const mode = src.slice(src.indexOf('async function retagRelevance'), src.indexOf('async function restoreStatLevels'));
check('the mode is known and admin-only', (KNOWN_MODES as readonly string[]).includes('retag-relevance') && /'record-edge-calls', 'retag-relevance'\]\.includes\(body\.mode\)/.test(src));
check('it reads only untagged communications', /is_statistical=eq\.false&policy_dimensions->>relevance=is\.null/.test(mode));
check('it writes only with apply', /if \(!apply\) continue;/.test(mode));
check('operational rows go to 0 with the old score kept', /previous: \{ net_score: score/.test(mode) && /net_score: 0, label: 'neutral'/.test(mode));

console.log(`${pass}/${total} passed`); if (pass !== total) Deno.exit(1);
