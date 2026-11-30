// Run: deno run --allow-read supabase/functions/_shared/tests/eurostat_history_test.ts
import { EUROSTAT_SERIES, eurostatUrl, parseJsonStat, approxRelease } from '../eurostat-history.ts';

let pass = 0, total = 0;
const check = (name: string, ok: boolean, detail = '') => { total++; pass += +ok; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ' | ' + detail : ''}`); };

// The shape Eurostat's API returns (prc_hicp_minr, one series), trimmed
const monthly = {
  id: ['freq', 'unit', 'coicop18', 'geo', 'time'], size: [1, 1, 1, 1, 3],
  dimension: { time: { category: { index: { '2026-08': 0, '2026-09': 1, '2026-10': 2 } } } },
  value: { '0': 3.1, '2': 4.0 },
};
const m = parseJsonStat(monthly);
check('monthly: periods as the first day, missing values skipped', JSON.stringify(m) === '[{"period":"2026-08-01","value":3.1},{"period":"2026-10-01","value":4}]', JSON.stringify(m));

const quarterly = {
  id: ['freq', 'unit', 's_adj', 'na_item', 'geo', 'time'], size: [1, 1, 1, 1, 1, 2],
  dimension: { time: { category: { index: { '2026-Q2': 1, '2026-Q1': 0 } } } },
  value: { '0': 0.2, '1': 0.4 },
};
const q = parseJsonStat(quarterly);
check('quarterly: quarters at their first month, oldest first', JSON.stringify(q) === '[{"period":"2026-01-01","value":0.2},{"period":"2026-04-01","value":0.4}]', JSON.stringify(q));

let threw = '';
try { parseJsonStat({ ...monthly, size: [1, 1, 2, 1, 3] }); } catch (e) { threw = (e as Error).message; }
check('refuses filters that select more than one series', /select 2 series/.test(threw), threw);

check('release date: period start plus the usual delay', approxRelease('2026-09-01', 33) === '2026-10-04' && approxRelease('2026-07-01', 122) === '2026-10-31');

const metrics = EUROSTAT_SERIES.map(s => s.met).join(',');
check('the live feed\'s monthly and quarterly series, by its metric names', metrics === 'HICP,Unemployment,GDP,Ind Prod,PPI,Retail,Construction', metrics);
check('URL: dataset, start and filters', eurostatUrl(EUROSTAT_SERIES[0], '2016-01') === 'https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/prc_hicp_minr?format=JSON&lang=EN&sinceTimePeriod=2016-01&geo=EA20&coicop18=TOTAL&unit=RCH_A');
check('every delay leaves room for the first release (≥ a month after the period starts)', EUROSTAT_SERIES.every(s => s.lagDays >= 31));

console.log(`\n${pass}/${total} passed`);
if (pass !== total) Deno.exit(1);
