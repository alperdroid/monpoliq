// Run: deno run --allow-read supabase/functions/_shared/tests/admin_key_test.ts
import { adminKeyMatches, ADMIN_KEY_HEADER } from '../admin-key.ts';

let pass = 0, total = 0;
const check = (name: string, ok: boolean) => { total++; pass += +ok; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`); };

const key = 'a3f9c2e81b7d4f60a5e2c9b1d8f3a7e4c6b0d2f9e1a8c3b5d7f2e4a6c8b0d1f3';
check('the same key is accepted', adminKeyMatches(key, key));
check('a trailing newline in the stored secret is tolerated', adminKeyMatches(key, key + '\n'));
check('a different key is refused', !adminKeyMatches(key.replace(/a/g, 'b'), key));
check('a prefix of the key is refused', !adminKeyMatches(key.slice(0, 40), key));
check('the key with extra characters is refused', !adminKeyMatches(key + 'x', key));
check('no header: refused', !adminKeyMatches(null, key) && !adminKeyMatches('', key));
check('secret unset: nothing is accepted', !adminKeyMatches(key, undefined) && !adminKeyMatches('', ''));
check('secret shorter than 32 characters: nothing is accepted', !adminKeyMatches('short-secret', 'short-secret'));

// the function takes the key before the signed-in check, from this header, against ADMIN_API_KEY
const src = await Deno.readTextFile(new URL('../../sentiment-analysis/index.ts', import.meta.url));
const fn = src.slice(src.indexOf('async function isAdminRequest'), src.indexOf('// ── DB persistence ──'));
check('isAdminRequest checks the key first, from x-admin-key against ADMIN_API_KEY',
  ADMIN_KEY_HEADER === 'x-admin-key' && /adminKeyMatches\(req\.headers\.get\(ADMIN_KEY_HEADER\), Deno\.env\.get\('ADMIN_API_KEY'\)\)/.test(fn)
  && fn.indexOf('adminKeyMatches') < fn.indexOf('ADMIN_EMAILS'));
check('the key is never logged', !/console\.(log|error|warn)\([^)]*(ADMIN_API_KEY|ADMIN_KEY_HEADER|x-admin-key)/.test(src));

console.log(`${pass}/${total} passed`); if (pass !== total) Deno.exit(1);
