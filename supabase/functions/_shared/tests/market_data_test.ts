// Run: deno run --allow-read supabase/functions/_shared/tests/market_data_test.ts
import { parseFredJson, parseFredCsv, parseEcbCsv, averagePathRate, valueAt, changeBp, compareWithModel, atMonthEnd, EURIBOR_SERIES, type MarketCurve } from '../market-data.ts';

let pass = 0, total = 0;
const check = (name: string, ok: boolean, detail = '') => { total++; pass += +ok; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ' | ' + detail : ''}`); };

const fred = parseFredJson({ observations: [
  { date: '2026-11-25', value: '4.61' }, { date: '2026-11-24', value: '4.63' }, { date: '2026-11-26', value: '.' },
] });
check('FRED: sorted, missing dropped', fred.length === 2 && fred[0].date === '2026-11-24' && fred[1].value === 4.61);

check('FRED csv: header skipped, gaps dropped', (() => { const o = parseFredCsv('observation_date,DGS2\n2026-11-24,4.63\n2026-11-25,\n2026-11-26,4.61\n'); return o.length === 2 && o[1].value === 4.61; })());

const ecb = parseEcbCsv(`KEY,FREQ,BENCHMARK_ITEM,DATA_TYPE_EST,TIME_PERIOD,OBS_VALUE
EST.B.EU000A2X2A25.WT,B,EU000A2X2A25,WT,2026-11-25,2.444
EST.B.EU000A2X2A25.WT,B,EU000A2X2A25,WT,2026-11-24,2.443
`);
check('ECB csv: columns by header, sorted', ecb.length === 2 && ecb[0].date === '2026-11-24' && ecb[1].value === 2.444);
check('ECB csv: empty/garbage → []', parseEcbCsv('').length === 0 && parseEcbCsv('a,b\n1,2').length === 0);

check('path: hike at day 30 over 3M', Math.abs(averagePathRate(4.0, 25, 30, 91) - (4.0 + 0.25 * 61 / 91)) < 1e-9);
check('path: meeting after horizon → flat', averagePathRate(4.0, 25, 120, 91) === 4.0);
check('path: no move → flat', averagePathRate(2.5, 0, 10, 365) === 2.5);

check('valueAt: last on/before date', valueAt(fred, '2026-11-24') === 4.63 && valueAt(fred, '2026-11-30') === 4.61 && valueAt(fred, '2026-11-01') === null);
check('changeBp: -2bp', changeBp(fred, '2026-11-24', '2026-11-25') === -2);

const curve: MarketCurve = { bank: 'FED', policy_rate: 4.0, policy_date: '2026-11-29', history: {} as any, points: [
  { tenor: 'Spot', rate: 3.88, date: 'd', series: 's', label: 'l' }, { tenor: '3M', rate: 4.16, date: 'd', series: 's', label: 'l' },
  { tenor: '1Y', rate: 4.56, date: 'd', series: 's', label: 'l' } ] };
const cmp = compareWithModel(curve, { hike: 0.6, cut: 0.1 }, 10);   // +12.5bp expected in 10 days
check('compare: spot model = spot rate', cmp[0].model_rate === 3.88 && cmp[0].gap_bp === 0);
check('compare: 1Y model ≈ 3.88 + 0.125·355/365, gap +55.8bp', Math.abs((cmp[2].model_rate ?? 0) - (3.88 + 0.125 * 355 / 365)) < 0.001 && cmp[2].gap_bp === 55.8);
check('compare: no prediction → model null', compareWithModel(curve, null, 10).every(r => r.model_rate === null && r.gap_bp === null));

check('monthly averages dated at the month end (leap year too), daily dates unchanged',
  JSON.stringify(atMonthEnd([{ date: '2024-02', value: 3.9 }, { date: '2026-11', value: 3.03 }, { date: '2026-11-27', value: 2.7 }]))
    === '[{"date":"2024-02-29","value":3.9},{"date":"2026-11-30","value":3.03},{"date":"2026-11-27","value":2.7}]');
check('Euribor 6M and 1Y monthly averages from the ECB Data Portal', EURIBOR_SERIES.map(s => s.id).join(' ') === 'FM/M.U2.EUR.RT.MM.EURIBOR6MD_.HSTA FM/M.U2.EUR.RT.MM.EURIBOR1YD_.HSTA');
console.log(`${pass}/${total} passed`); if (pass !== total) Deno.exit(1);
