// Run: deno run --allow-read supabase/functions/_shared/tests/canonical_url_test.ts
import { canonicalUrl } from '../canonical-url.ts';

let pass = 0, total = 0;
const check = (name: string, ok: boolean, detail = '') => { total++; pass += +ok; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ' | ' + detail : ''}`); };

// Eurostat's releases of one day (feed of 7 Dec 2026): GDP and services production must stay two documents
const gdp = 'https://ec.europa.eu/eurostat/product?code=2-07122026-ap', services = 'https://ec.europa.eu/eurostat/product?code=4-07122026-bp';
check('two Eurostat releases of one day are two documents', canonicalUrl(gdp) !== canonicalUrl(services), canonicalUrl(gdp));
check('one Eurostat release by two links is one', canonicalUrl(gdp) === canonicalUrl(gdp.replace('https://', 'http://').replace('?code=2', '?foo=1&code=2')));
check('the English and German copy of an ECB page are one', canonicalUrl('https://www.ecb.europa.eu//press/key/date/2026/html/ecb.sp260325_1~6b0b29cdd4.en.html')
  === canonicalUrl('https://www.ecb.europa.eu/press/key/date/2026/html/ecb.sp260325_1~6b0b29cdd4.de.html'));
check('tracking queries are dropped', canonicalUrl('https://www.federalreserve.gov/newsevents/speech/powell20251014a.htm?utm_source=x#top')
  === canonicalUrl('https://www.federalreserve.gov/newsevents/speech/powell20251014a.htm'));
check('Bundesbank German and English paths are one', canonicalUrl('https://www.bundesbank.de/de/presse/reden/rede-123456')
  === canonicalUrl('https://www.bundesbank.de/en/press/speeches/rede-987654'));

const src = await Deno.readTextFile(new URL('../../sentiment-analysis/index.ts', import.meta.url));
check('the scrape uses the shared function (no copy of its own)', /import \{ canonicalUrl \} from '\.\.\/_shared\/canonical-url\.ts'/.test(src) && !/\nfunction canonicalUrl\(/.test(src));
const bf = src.slice(src.indexOf("if (body.mode === 'backfill-fred' || body.mode === 'backfill-eurostat')"));
check('the Eurostat backfill takes a series filter and fills gaps only when asked', /backfillEurostat\(from, to, metrics\)/.test(bf) && /body\.gaps_only === true/.test(bf) && /45 \* 86400000/.test(bf));

console.log(`${pass}/${total} passed`); if (pass !== total) Deno.exit(1);
