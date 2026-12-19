// Run: deno run --allow-read supabase/functions/_shared/tests/text_clean_test.ts
import { stripControlChars } from '../text-clean.ts';

let pass = 0, total = 0;
const check = (name: string, ok: boolean) => { total++; pass += +ok; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`); };

check('two-byte letters read as text', stripControlChars('\u0000T\u0000h\u0000e\u0000 \u0000e\u0000u\u0000r\u0000o') === 'The euro');
check('no NUL or other control character is left', !/[\u0000-\u0008\u000B\u000E-\u001F\u007F]/.test(stripControlChars('a\u0000b\u0001c\u001Fd\u007Fe\u000Bf')));
check('the page marker \\f, tabs and line breaks stay', stripControlChars('page 1\fpage 2\tx\ny\rz') === 'page 1\fpage 2\tx\ny\rz');
check('ordinary text is unchanged', stripControlChars('Inflation is 2.4% — “restrictive” stance, Germán Bernácer') === 'Inflation is 2.4% — “restrictive” stance, Germán Bernácer');

// the PDF reader and the page fetcher both clean their text
const src = await Deno.readTextFile(new URL('../../sentiment-analysis/index.ts', import.meta.url));
const pdf = src.slice(src.indexOf('export async function extractPdfText'), src.indexOf('export const PAGE_SEP'));
const page = src.slice(src.indexOf('async function fetchPageText'), src.indexOf('// ── XML helpers ──'));
check('extractPdfText cleans every page it returns', /stripControlChars\(showTextOf\(/.test(pdf) && !/showTextOf\(p\)\.replace/.test(pdf) && !/return showTextOf\(raw\)\.replace/.test(pdf));
check('fetchPageText cleans pages and PDFs', /stripControlChars\(/.test(page));

console.log(`${pass}/${total} passed`); if (pass !== total) Deno.exit(1);
