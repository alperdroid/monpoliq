// Run: deno run --allow-read supabase/functions/_shared/tests/sep_tables_test.ts
import {
  parseSepTable, sepDeltas, scoreSepDeltas, scoreSepTable, sepTableUrls, sepDatesFrom, sepTitle, sepDate8, isSepMonth, SEP_SCORE_OPTIONS,
} from '../sep-tables.ts';

let pass = 0, total = 0;
const check = (name: string, ok: boolean, detail = '') => { total++; pass += +ok; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ' | ' + detail : ''}`); };
const read = (f: string) => Deno.readTextFileSync(new URL(f, import.meta.url));

const dec = parseSepTable(read('./sep_fixture_2026_12.html'))!;
check('Dec 2026: columns 2026–2029 and the longer run', dec.columns.join() === '2026,2027,2028,2029,Longer run', dec.columns.join());
check('Dec 2026: the median dots and September’s', dec.current.fed_funds.join('/') === '4.1/4.6/4.1/3.6/3.4' && dec.previous.fed_funds.join('/') === '4.1/4.1/3.9/3.6/3.2' && dec.previousLabel === 'September projection');
check('Dec 2026: economic projections and core PCE without a longer run', dec.current.gdp[0] === 2.9 && dec.current.unemployment[1] === 4.2 && dec.current.core_pce[4] === null);
check('Dec 2026: the score the stored row has (+0.275), from the Fed’s own numbers', scoreSepDeltas(sepDeltas(dec)).score === 0.275);
const dots = sepDeltas(dec, { economy: false, yearAfter: true });
check('the dot plot alone: this year, next, the year after, the longer run', dots.map(d => d.name).join() === 'FFR current yr,FFR next yr,FFR year after,FFR longer-run' && scoreSepDeltas(dots).score > 0.5);
check('dotWeight scales only the dots', sepDeltas(dec, { dotWeight: 2 }).filter(d => d.name.startsWith('FFR')).every(d => d.weight >= 4) && sepDeltas(dec, { dotWeight: 2 }).find(d => d.name === 'GDP current yr')!.weight === 2);

const mar = parseSepTable(read('./sep_fixture_2017_03.html'))!;
check('Mar 2017: three years and the longer run, previous = December', mar.columns.join() === '2017,2018,2019,Longer run' && mar.previousLabel === 'December projection');
check('Mar 2017: dots 1.4/2.1/3.0/3.0 against 1.4/2.1/2.9/3.0', mar.current.fed_funds.join('/') === '1.4/2.1/3/3' && mar.previous.fed_funds.join('/') === '1.4/2.1/2.9/3');
check('a page without a table reads as nothing', parseSepTable('<html><body>Page not found</body></html>') === null);


// the published score (owner, Dec 2026): the dots twice, plus the year after next
check('published score: dots ×2 and the year after next (Dec 2026 +0.373)', SEP_SCORE_OPTIONS.dotWeight === 2 && SEP_SCORE_OPTIONS.yearAfter === true && scoreSepTable(dec).score === 0.373, String(scoreSepTable(dec).score));
check('both addresses the Fed has used (fomcprojtable20220316.htm)', sepTableUrls('20220316').join(' ').includes('fomcprojtabl20220316.htm') && sepTableUrls('20220316')[1].endsWith('fomcprojtable20220316.htm'));
check('SEP dates from a calendar page, either spelling', sepDatesFrom('<a href="/monetarypolicy/fomcprojtabl20210317.htm"> <a href="/monetarypolicy/fomcprojtable20220316.htm"> <a href="x/fomcprojtabl20210317.htm">').join() === '20210317,20220316');
check('the stored title and back', sepTitle('20261209') === 'FOMC Summary of Economic Projections — 12/09/2026' && sepDate8(sepTitle('20261209')) === '20261209');
check('SEP months only', isSepMonth('20261209') && isSepMonth('20200315') && !isSepMonth('20261028'));

console.log(`${pass}/${total} passed`); if (pass !== total) Deno.exit(1);
