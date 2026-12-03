// Run: deno run --allow-read supabase/functions/_shared/tests/taylor_rules_test.ts
import { xlsxSheet, parseHlw, parseLw, zipEntries, parseHlwVintages, vintageKnownIn, HLW_SHEET, type HlwPoint, type HlwVintage } from '../hlw.ts';
import { buildTaylorPanel, hlwKnownIn, monthlyMean, ruleRecord, realtimeInputs, rstarKnownIn, RULES, taylorRules, FLOOR, type TaylorRow } from '../taylor-rules.ts';
import { monthRange, type Obs } from '../reaction-function.ts';

let pass = 0, total = 0;
const check = (name: string, ok: boolean, detail = '') => { total++; pass += +ok; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ' | ' + detail : ''}`); };
const near = (a: number | null | undefined, b: number, tol = 1e-9) => a != null && Math.abs(a - b) < tol;

// ── a small .xlsx built here: a zip of deflated XML parts, laid out like the New York Fed's file ──
async function deflate(s: string): Promise<Uint8Array> {
  const stream = new Blob([new TextEncoder().encode(s)]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
async function zip(files: Record<string, string>): Promise<Uint8Array> {
  const enc = new TextEncoder(), parts: Uint8Array[] = [], central: Uint8Array[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const nb = enc.encode(name), data = await deflate(text), raw = enc.encode(text).length;
    const local = new Uint8Array(30 + nb.length), lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true); lv.setUint16(8, 8, true); lv.setUint32(18, data.length, true); lv.setUint32(22, raw, true); lv.setUint16(26, nb.length, true);
    local.set(nb, 30);
    const cd = new Uint8Array(46 + nb.length), cv = new DataView(cd.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(10, 8, true); cv.setUint32(20, data.length, true); cv.setUint32(24, raw, true);
    cv.setUint16(28, nb.length, true); cv.setUint32(42, offset, true); cd.set(nb, 46);
    parts.push(local, data); central.push(cd); offset += local.length + data.length;
  }
  const cdSize = central.reduce((s, c) => s + c.length, 0);
  const end = new Uint8Array(22), ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, central.length, true); ev.setUint16(10, central.length, true); ev.setUint32(12, cdSize, true); ev.setUint32(16, offset, true);
  const all = [...parts, ...central, end], out = new Uint8Array(all.reduce((s, p) => s + p.length, 0));
  let p = 0; for (const a of all) { out.set(a, p); p += a.length; }
  return out;
}
const strings = ['Natural Rate (r*)', 'Output Gap', 'Date', 'US', 'Canada', 'Euro Area', 'NA', 'info'];
const s = (col: string, row: number, text: string) => `<c r="${col}${row}" t="s"><v>${strings.indexOf(text)}</v></c>`;
const n = (col: string, row: number, v: number) => `<c r="${col}${row}"><v>${v}</v></c>`;
const sheet = `<worksheet><sheetData>
<row r="1"><c r="A1" t="inlineStr"><is><t>Final data point: 2026Q2</t></is></c></row>
<row r="2">${s('E', 2, 'Natural Rate (r*)')}${s('I', 2, 'Output Gap')}</row>
<row r="3">${s('A', 3, 'Date')}${s('E', 3, 'US')}${s('F', 3, 'Canada')}${s('G', 3, 'Euro Area')}${s('I', 3, 'US')}${s('J', 3, 'Canada')}${s('K', 3, 'Euro Area')}</row>
<row r="4">${n('A', 4, 45748)}${n('E', 4, 1.2)}${n('F', 4, 1.9)}${s('G', 4, 'NA')}${n('I', 4, -0.5)}${n('J', 4, 1)}${s('K', 4, 'NA')}</row>
<row r="5">${n('A', 5, 46113)}${n('E', 5, 1.0086)}${n('F', 5, 1.76)}${n('G', 5, 0.0855)}${n('I', 5, -0.1138)}${n('J', 5, 1.45)}${n('K', 5, -0.1818)}</row>
</sheetData></worksheet>`;
const file = await zip({
  'xl/workbook.xml': `<workbook><sheets><sheet name="info" sheetId="8" r:id="rId1"/><sheet name="HLW Estimates" sheetId="6" r:id="rId2"/></sheets></workbook>`,
  'xl/_rels/workbook.xml.rels': `<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/></Relationships>`,
  'xl/sharedStrings.xml': `<sst>${strings.map(t => `<si><t>${t}</t></si>`).join('')}</sst>`,
  'xl/worksheets/sheet1.xml': `<worksheet><sheetData><row r="1">${s('A', 1, 'info')}</row></sheetData></worksheet>`,
  'xl/worksheets/sheet2.xml': sheet,
});
check('zip: every entry found by name', [...zipEntries(file).keys()].length === 5 && zipEntries(file).has('xl/worksheets/sheet2.xml'));
const rows = await xlsxSheet(file, HLW_SHEET);
check('xlsx: the sheet found by its name, shared and inline strings read', rows[0].A === 'Final data point: 2026Q2' && rows[2].G === 'Euro Area' && rows[4].E === '1.0086');
const us = parseHlw(rows, 'US'), ea = parseHlw(rows, 'Euro Area');
check('HLW: columns found by their headers; Excel dates to quarters', us.length === 2 && us[1].start === '2026-04' && us[0].start === '2025-04' && near(us[1].rstar, 1.0086) && near(us[1].gap, -0.1138),
  JSON.stringify(us));
check('HLW: "NA" quarters left out (euro area starts later)', ea.length === 1 && near(ea[0].rstar, 0.0855) && near(ea[0].gap, -0.1818));

// ── timing: what was known in each month ──
const hlw: HlwPoint[] = [{ start: '2026-01', rstar: 1, gap: 0 }, { start: '2026-04', rstar: 1.1, gap: -0.2 }];
check('HLW known in a month: the quarter before its quarter, else the latest', hlwKnownIn(hlw, '2026-04')?.start === '2026-01' && hlwKnownIn(hlw, '2026-07')?.start === '2026-04'
  && hlwKnownIn(hlw, '2026-12')?.start === '2026-04' && hlwKnownIn(hlw, '2026-03') === null);
check('monthly mean of daily rates', near(monthlyMean([{ date: '2020-01-02', value: 1 }, { date: '2020-01-30', value: 2 }, { date: '2020-02-03', value: 5 }]).get('2020-01'), 1.5));

// ── the rules ──
const row = (o: Partial<TaylorRow>): TaylorRow => ({ month: '2026-06', rate: 3, infl: 3, rstar: 1, gap: -1, hlwQuarter: '2026Q1', gapYearBefore: 0, rateBefore: 2.5, market: 3.2, ...o });
const f = Object.fromEntries(RULES.map(r => [r.id, r.f]));
check('Taylor (1993): r* + π + 0.5(π − 2) + 0.5·gap', near(f.taylor(row({})), 1 + 3 + 0.5 - 0.5));
check('balanced approach: twice the weight on the gap', near(f.balanced(row({})), 1 + 3 + 0.5 - 1));
check('first difference: from the rate 3 months before, by the inflation gap and the change in the output gap', near(f.first_difference(row({})), 2.5 + 0.5 - 0.5)
  && f.first_difference(row({ rateBefore: null })) === null);
check('Taylor with r* fixed at 2%', near(f.taylor_fixed(row({})), 2 + 3 + 0.5 - 0.5));

// ── panel and record on made-up data (from 1999: the first month with inflation a year on, published a month late, is Feb 2000) ──
const months = monthRange('1999-01', '2010-12');
const rate = months.map((_, i) => 3 + 2 * Math.sin(i / 10));
const obs = (xs: number[], daily = false): Obs[] => xs.map((v, i) => ({ date: daily ? `${months[i]}-15` : months[i], value: v }));
const idx = months.map((_, i) => 100 * 1.02 ** (i / 12));
const quarters: HlwPoint[] = months.filter(m => ['01', '04', '07', '10'].includes(m.slice(5))).map(m => ({ start: m, rstar: 1, gap: 0 }));
const panel = buildTaylorPanel('FED', { rate: obs(rate, true), inflation: obs(idx), hlw: quarters, market: obs(rate.map(r => r + 0.1)) });
const p = panel.find(r => r.month === '2005-06')!;
check('Fed: core PCE index year on year, one month late; HLW one quarter late', near(p.infl, 2, 1e-9) && p.hlwQuarter === '2005Q1' && near(p.rateBefore, rate[months.indexOf('2005-03')]),
  JSON.stringify(p));
// a rule that sits above the rate exactly when it is about to rise calls every move
const leading = (r: TaylorRow) => { const i = months.indexOf(r.month); return rate[i + 6] != null ? r.rate + Math.sign(rate[i + 6] - r.rate) : null; };
const rec = ruleRecord(panel, leading);
check('record: a rule on the side the rate moved to calls every move', rec.direction.moves > 20 && rec.direction.right === rec.direction.moves && rec.fit.from === '2000-02',
  JSON.stringify(rec));
const floored = panel.map(r => (r.month >= '2003-01' && r.month < '2004-01' ? { ...r, rate: 0.1 } : r));
check('record: months at the lower bound left out', ruleRecord(floored, leading).fit.n === rec.fit.n - floored.filter(r => r.rate < FLOOR && r.month >= '2000-01').length);
const res = taylorRules('FED', { rate: obs(rate, true), inflation: obs(idx), hlw: quarters, market: obs(rate.map(r => r + 0.1)) });
const t = res.rules.find(r => r.id === 'taylor')!;
// inflation 2%, r* 1, gap 0: the Taylor rule says 3%
check('reading: latest month, inputs, prescription and gap', res.as_of === '2010-12' && near(res.inputs.rstar, 1) && near(t.prescription, 3, 1e-6)
  && t.gap_bp === Math.round((3 - rate[rate.length - 1]) * 100) && res.series[0].month === '2000-02',
  JSON.stringify({ as_of: res.as_of, inputs: res.inputs, t: t.prescription, gap: t.gap_bp, actual: res.actual_rate }));

// ── real-time vintages: one sheet per quarter, read once; the vintage known in a month ──
const vfile = await zip({
  'xl/workbook.xml': `<workbook><sheets><sheet name="2016Q1" sheetId="1" r:id="rId1"/><sheet name="2015Q4" sheetId="2" r:id="rId2"/><sheet name="info" sheetId="3" r:id="rId3"/></sheets></workbook>`,
  'xl/_rels/workbook.xml.rels': `<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Target="worksheets/sheet3.xml"/></Relationships>`,
  'xl/sharedStrings.xml': `<sst>${strings.map(t => `<si><t>${t}</t></si>`).join('')}</sst>`,
  'xl/worksheets/sheet1.xml': sheet,
  'xl/worksheets/sheet2.xml': sheet.replace('46113', '45930'),
  'xl/worksheets/sheet3.xml': `<worksheet><sheetData><row r="1">${s('A', 1, 'info')}</row></sheetData></worksheet>`,
});
const vint = await parseHlwVintages(vfile);
check('vintages: every quarter sheet read, in order; other sheets skipped', vint.map(v => v.quarter).join() === '2015Q4,2016Q1' && vint[1].US.length === 2 && vint[0].EA.length === 1);
const vs: HlwVintage[] = ['2019Q4', '2020Q1', '2020Q2', '2022Q4'].map(q => ({ quarter: q, US: [], EA: [] }));
check('vintage known in a month: two quarters after its last data point; none when over a year old',
  vintageKnownIn(vs, '2020-06')?.quarter === '2019Q4' && vintageKnownIn(vs, '2020-07')?.quarter === '2020Q1' && vintageKnownIn(vs, '2021-06')?.quarter === '2020Q2'
  && vintageKnownIn(vs, '2021-07') === null && vintageKnownIn(vs, '2023-04')?.quarter === '2022Q4' && vintageKnownIn(vs, '2019-12') === null);

// the rules as published: each month takes its vintage's latest quarter; hindsight and real time on the same months
const rtMonths = monthRange('2013-01', '2020-12');
const rtRate = rtMonths.map((_, i) => 3 + 2 * Math.sin(i / 10));
const rtObs = (xs: number[], daily = false): Obs[] => xs.map((v, i) => ({ date: daily ? `${rtMonths[i]}-15` : rtMonths[i], value: v }));
const qs = rtMonths.filter(m => ['01', '04', '07', '10'].includes(m.slice(5)));
const today: HlwPoint[] = qs.map(m => ({ start: m, rstar: 1, gap: 0 }));
// each vintage saw r* at 2 and a gap of +1 for every quarter
const qName = (m: string) => `${m.slice(0, 4)}Q${Math.ceil(+m.slice(5) / 3)}`;
const vintages: HlwVintage[] = qs.map((m, i) => ({ quarter: qName(m), US: qs.slice(0, i + 1).map(q => ({ start: q, rstar: 2, gap: 1 })), EA: [] }));
const rtData = { rate: rtObs(rtRate, true), inflation: rtObs(rtMonths.map((_, i) => 100 * 1.02 ** (i / 12))), hlw: today, market: rtObs(rtRate.map(r => r + 0.1)), vintages };
const rtIn = realtimeInputs(buildTaylorPanel('FED', rtData), vintages, 'US');
const jul16 = rtIn.get('2016-07');
check('real-time inputs from 2016: July 2016 reads the 2016Q1 release, its latest quarter', [...rtIn.keys()].sort()[0] === '2016-01'
  && jul16?.vintage === '2016Q1' && near(jul16.rstar, 2) && near(jul16.gap, 1) && near(jul16.gapYearBefore, 1), JSON.stringify(jul16));
const rtRes = taylorRules('FED', rtData);
const j = rtRes.series.find(x => x.month === '2016-07')!, t15 = rtRes.series.find(x => x.month === '2015-07')!;
// inflation 2%: today's estimates (r* 1, gap 0) give 3; as published (r* 2, gap 1) 2 + 2 + 0.5 = 4.5
check('series: today’s estimates and as published, the latter only from 2016', near(j.taylor as number, 3, 1e-6) && near(j.taylor_rt as number, 4.5, 1e-6)
  && t15.taylor_rt === undefined && rtRes.realtime?.from === '2016-01', JSON.stringify({ j, realtime: rtRes.realtime }));
const tr = rtRes.rules.find(x => x.id === 'taylor')!.realtime!;
check('real-time record: hindsight and as published on the same months', tr.today.fit.n === tr.published.fit.n && tr.published.fit.n > 30
  && near(tr.published.fit.mean_gap - tr.today.fit.mean_gap, 1.5, 0.011) && tr.today.fit.from === tr.published.fit.from, JSON.stringify(tr));
const noRt = taylorRules('FED', { ...rtData, vintages: [] });
check('without the vintages the real-time view is left out', noRt.realtime === null && noRt.rules.every(x => x.realtime === null));

// ── other published r*: Laubach–Williams (one-sided columns only) and dated estimates; the level rules as a range ──
const lwRows = [
  { A: 'Estimates based on data available on November 25, 2026.  Final data point: 2026Q3' },
  { C: 'One-Sided Estimates', H: 'Two-Sided Estimates' },
  { A: 'Date', C: 'rstar', D: 'g', E: 'z', F: 'Output gap', H: 'rstar', I: 'g', J: 'z', K: 'Output gap' },
  { A: '46113', C: '1.59', D: '2.5', E: '-1', F: '0.59', H: '1.54', K: '0.18' },
  { A: '46204', C: '1.54', D: '2.6', E: '-1.2', F: '0.37', H: '9', K: '9' },
];
const lw = parseLw(lwRows);
check('Laubach–Williams: the one-sided r* and gap, not the two-sided', lw.length === 2 && lw[1].start === '2026-07' && near(lw[1].rstar, 1.54) && near(lw[0].gap, 0.59), JSON.stringify(lw));
const sep = { label: 'FOMC', source: 'SEP', dated: [{ date: '2026-06-17', value: 1.1 }, { date: '2026-09-16', value: 1.2 }] };
check('r* sources known in a month: quarterly one quarter late, dated from their date',
  rstarKnownIn({ label: 'LW', source: 'NY Fed', quarterly: lw }, '2026-11')?.as_of === '2026Q3' && rstarKnownIn({ label: 'LW', source: 'NY Fed', quarterly: lw }, '2026-09')?.as_of === '2026Q2'
  && rstarKnownIn(sep, '2026-09')?.value === 1.2 && rstarKnownIn(sep, '2026-08')?.value === 1.1 && rstarKnownIn(sep, '2026-05') === null);
const ranged = taylorRules('FED', { ...rtData, rstarSources: [{ label: 'high', source: 'x', dated: [{ date: '2015-01-01', value: 2.5 }] }] });
const tRange = ranged.rules.find(x => x.id === 'taylor')!.prescription_range, fdRange = ranged.rules.find(x => x.id === 'first_difference')!.prescription_range;
// today's r* is 1, the other source 2.5: the Taylor rule moves one for one; the first-difference rule has no r*
check('the level rules read with every published r*; rules without r* have no range', ranged.rstar_estimates.length === 2
  && !!tRange && near(tRange[1] - tRange[0], 1.5, 0.011) && fdRange === null && taylorRules('FED', rtData).rules.every(x => x.prescription_range === null),
  JSON.stringify({ est: ranged.rstar_estimates, tRange }));

console.log(`${pass}/${total} passed`); if (pass !== total) Deno.exit(1);
