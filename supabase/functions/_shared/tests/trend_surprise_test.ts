// Run: deno run --allow-read supabase/functions/_shared/tests/trend_surprise_test.ts
import { trendExpectation, applyTrendSurprise, directionFor, type SurprisableItem } from '../consensus-surprise.ts';

let pass = 0, total = 0;
const check = (name: string, ok: boolean, detail = '') => { total++; pass += +ok; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ' | ' + detail : ''}`); };
console.log = ((orig) => (...a: unknown[]) => { if (!String(a[0]).startsWith('surprise index')) orig(...a); })(console.log);

const cpi = [3.0, 3.1, 3.0, 3.1, 3.0, 3.1].map((v, i) => ({ item_date: `2026-0${i + 1}-15`, stat_metric: 'CPI YoY', stat_value: v }));
const e = trendExpectation(cpi, 'CPI YoY', '2026-07-15');
check('expected = previous print', e?.expected === 3.1);
check('sigma = RMS of changes (0.1 each)', Math.abs((e?.sigma ?? 0) - 0.1) < 1e-9 && e?.n === 5);
check('only earlier prints of the same series', trendExpectation(cpi, 'CPI YoY', '2026-03-15') === null && trendExpectation(cpi, 'Core CPI YoY', '2026-07-15') === null);

const item = (v: number, metric = 'CPI YoY', level = 0.2): SurprisableItem => ({ bank: 'FED', item_date: '2026-07-15', title: 'CPI', is_statistical: true,
  net_score: level, label: 'neutral', reasons: [], stat_metric: metric, stat_value: v, stat_weight: 1 });
const hot = applyTrendSurprise([item(3.3)], cpi)[0];       // +0.2 vs previous = 2 sigma → hawkish surprise
check('hot print: hawkish, blend 0.35·level + 0.65·tanh(z/2)', Math.abs(hot.net_score - (0.35 * 0.2 + 0.65 * Math.tanh(1))) < 0.001 && hot.label === 'hawkish', String(hot.net_score));
check('reason records the expectation', hot.reasons.some(r => r.startsWith('surprise: actual 3.3 vs previous 3.1')));
const ur = [4.0, 4.1, 4.0, 4.1, 4.0, 4.1].map((v, i) => ({ item_date: `2026-0${i + 1}-05`, stat_metric: 'Unemployment', stat_value: v }));
const jobs = applyTrendSurprise([{ ...item(3.9, 'Unemployment', 0), item_date: '2026-07-05' }], ur)[0];
check('slack metric: lower unemployment is hawkish', directionFor('Unemployment') === 'lh' && jobs.net_score > 0);
const short = applyTrendSurprise([item(5, 'New Series', 0.3)], [])[0];
check('too little history: level score kept', short.net_score === 0.3 && short.reasons.length === 0);

console.info(`${pass}/${total} passed`); if (pass !== total) Deno.exit(1);
