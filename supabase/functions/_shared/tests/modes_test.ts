// Run: deno run --allow-read supabase/functions/_shared/tests/modes_test.ts
import { KNOWN_MODES, unknownModeError } from '../modes.ts';

let pass = 0, total = 0;
const check = (name: string, ok: boolean, detail = '') => { total++; pass += +ok; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ' | ' + detail : ''}`); };

const src = await Deno.readTextFile(new URL('../../sentiment-analysis/index.ts', import.meta.url));
const handler = src.slice(src.indexOf('// ── Handler ──'));
const dispatched = [...new Set([...handler.matchAll(/body\.mode === '([a-z-]+)'/g)].map(m => m[1]))];
const missing = dispatched.filter(m => !(KNOWN_MODES as readonly string[]).includes(m));
const adminList = handler.match(/if \(\[([^\]]+)\]\.includes\(body\.mode\)\)/)?.[1] ?? '';
const adminModes = [...adminList.matchAll(/'([a-z-]+)'/g)].map(m => m[1]);
check('every mode the handler dispatches is known', missing.length === 0, missing.join(', '));
check('every mode but the read-only access check is admin-gated (verify_jwt is off: modes write data)',
  dispatched.filter(m => m !== 'text-signals-access' && !adminModes.includes(m)).length === 0,
  dispatched.filter(m => m !== 'text-signals-access' && !adminModes.includes(m)).join(', '));
check('every admin-gated mode is known', adminModes.length > 5 && adminModes.every(m => (KNOWN_MODES as readonly string[]).includes(m)), String(adminModes.length));
check('every known mode is handled (or is the scrape)', KNOWN_MODES.every(m => m === 'scrape' || dispatched.includes(m)),
  KNOWN_MODES.filter(m => m !== 'scrape' && !dispatched.includes(m)).join(', '));
check('no mode, or scrape, runs the scrape', unknownModeError(undefined) === null && unknownModeError('') === null && unknownModeError('scrape') === null);
check('known modes pass', unknownModeError('restore-stat-levels') === null && unknownModeError('backfill-fed-history') === null);
check('an unknown mode is refused', /unknown mode "restore-levels"/.test(unknownModeError('restore-levels') ?? '') && unknownModeError(42) !== null);
check('the guard runs before anything else in the handler',
  handler.indexOf('unknownModeError(body.mode)') > 0 && handler.indexOf('unknownModeError(body.mode)') < handler.indexOf('beginRun('));

console.log(`${pass}/${total} passed`); if (pass !== total) Deno.exit(1);
