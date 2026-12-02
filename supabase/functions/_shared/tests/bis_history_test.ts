// Run: deno run --allow-read supabase/functions/_shared/tests/bis_history_test.ts
import { unzipFirst, parseCsv, bisRows, bisTitle, rolePhrase, notMemberWhenSpeaking, isRateSetterOn, bisHistoryEntries, CsvStream, bisArchiveEntries } from '../bis-history.ts';
import { edgeCallRow } from '../edge-calls.ts';

let pass = 0, total = 0;
const check = (name: string, ok: boolean, detail = '') => { total++; pass += +ok; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ' | ' + detail : ''}`); };

// a one-file zip, deflated, built here (local header + data + central directory + end record)
async function zipOf(name: string, text: string): Promise<Uint8Array> {
  const raw = new TextEncoder().encode(text);
  const data = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
  const nm = new TextEncoder().encode(name);
  const lh = new Uint8Array(30 + nm.length), cd = new Uint8Array(46 + nm.length), end = new Uint8Array(22);
  const L = new DataView(lh.buffer), C = new DataView(cd.buffer), E = new DataView(end.buffer);
  L.setUint32(0, 0x04034b50, true); L.setUint16(8, 8, true); L.setUint32(18, data.length, true); L.setUint32(22, raw.length, true); L.setUint16(26, nm.length, true); lh.set(nm, 30);
  C.setUint32(0, 0x02014b50, true); C.setUint16(10, 8, true); C.setUint32(20, data.length, true); C.setUint32(24, raw.length, true); C.setUint16(28, nm.length, true); C.setUint32(42, 0, true); cd.set(nm, 46);
  E.setUint32(0, 0x06054b50, true); E.setUint16(8, 1, true); E.setUint16(10, 1, true); E.setUint32(12, cd.length, true); E.setUint32(16, lh.length + data.length, true);
  const out = new Uint8Array(lh.length + data.length + cd.length + end.length);
  out.set(lh, 0); out.set(data, lh.length); out.set(cd, lh.length + data.length); out.set(end, lh.length + data.length + cd.length);
  return out;
}

const english = 'The Governing Council will keep interest rates at the level needed to bring inflation back to our target in a timely manner, and we will continue to follow a data-dependent approach to the appropriate level and duration of restriction. ';
const csv = 'url,title,description,date,text,author\n'
  + `https://www.bis.org/review/r190101a.htm,"Ignazio Visco: Monetary policy, ""data"" and the outlook","Speech by Mr Ignazio Visco, Governor of the Bank of Italy, at the Annual Meeting, Rome, 31 May 2019.",2019-05-31 00:00:00,"## Title\n\n${english.repeat(4)}",Ignazio Visco\n`
  + `https://www.bis.org/review/r190102a.htm,Boris Vujčić: Croatia and the euro,"Speech by Mr Boris Vujčić, Governor of the Croatian National Bank, at a conference, Zagreb, 3 June 2019.",2019-06-03 00:00:00,"${english.repeat(4)}",Boris Vujčić\n`
  + `https://www.bis.org/review/r190103a.htm,Remarks on growth,"Speech by Mr John C Williams, President and Chief Executive Officer of the Federal Reserve Bank of New York, at a forum, New York, 4 June 2019.",2019-06-04 00:00:00,"${english.repeat(4)}",John C Williams\n`
  + `https://www.bis.org/review/r190104a.htm,Claudia Buch: Handover,"Welcome remarks by Prof Claudia Buch, Vice-President of the Deutsche Bundesbank, to mark the change in office of the President of the Deutsche Bundesbank, 11 January 2019.",2019-01-11 00:00:00,"${english.repeat(4)}",Claudia Buch\n`
  + `https://www.bis.org/review/r190105a.htm,Olli Rehn: Green finance,"Speech by Mr Olli Rehn, Governor of the Bank of Finland (at time of speaking Deputy Governor of the Bank of Finland), at a summit, Helsinki, 13 June 2018.",2019-06-13 00:00:00,"${english.repeat(4)}",Olli Rehn\n`
  + `https://www.bis.org/review/r190106a.htm,Loretta J Mester: Outlook,"Speech by Ms Loretta J Mester, President and Chief Executive Officer of the Federal Reserve Bank of Cleveland, at a forum, Cleveland, 5 June 2019.",2019-06-05 00:00:00,"${english.repeat(4)}",Loretta J Mester\n`;

const unzipped = new TextDecoder().decode(await unzipFirst(await zipOf('speeches_2019.csv', csv)));
check('unzips a deflated archive', unzipped === csv);
check('CSV: quoted commas, doubled quotes, line breaks', parseCsv('a,"b, ""c""\nd"\n1,2\n').length === 2 && parseCsv('a,"b, ""c""\nd"\n')[0][1] === 'b, "c"\nd');
const rows = bisRows(unzipped);
check('rows by column name', rows.length === 6 && rows[0].date === '2019-05-31' && rows[0].author === 'Ignazio Visco');
check('title keeps "Speaker: Title" and adds the speaker when missing', bisTitle(rows[0]) === 'Ignazio Visco: Monetary policy, "data" and the outlook' && bisTitle(rows[2]) === 'John C Williams: Remarks on growth');
check('role phrase is the speaker\'s own', rolePhrase(rows[3].description, rows[3].author) === ', Vice-President of the Deutsche Bundesbank');
check('"at time of speaking Deputy" and "former" are not members', notMemberWhenSpeaking(rolePhrase(rows[4].description, rows[4].author)) && notMemberWhenSpeaking(', former President of the Deutsche Bundesbank'));
check('governors count once their country is in the euro area', !isRateSetterOn({ bank: 'ECB', institution: 'Croatian National Bank' }, '2022-12-31') && isRateSetterOn({ bank: 'ECB', institution: 'Croatian National Bank' }, '2023-01-01'));
check('Reserve Bank presidents count in voting years', isRateSetterOn({ bank: 'FED', institution: 'Federal Reserve Bank of New York' }, '2019-06-04') && isRateSetterOn({ bank: 'FED', institution: 'Federal Reserve Bank of Cleveland' }, '2020-01-10') && !isRateSetterOn({ bank: 'FED', institution: 'Federal Reserve Bank of Cleveland' }, '2019-06-05'));
const ecb = bisHistoryEntries(rows, 'ECB', 2019), fed = bisHistoryEntries(rows, 'FED', 2019);
check('ECB: Visco kept; Croatia before 2023, the Vice-President and the deputy left out',
  ecb.entries.length === 1 && ecb.entries[0].institution === 'Bank of Italy' && ecb.skipped.some(s => s.status === 'not yet in the euro area') && ecb.skipped.some(s => s.status === 'not a member when speaking'),
  JSON.stringify(ecb.skipped));
check('FED: New York kept, Cleveland out of its voting year', fed.entries.length === 1 && /New York/.test(fed.entries[0].institution) && fed.skipped[0]?.status === 'bank not voting that year');

// streamed reading (the edge function): any chunking gives the same rows, and the archive gives the same speeches
const tricky = 'a,"b, ""c""\r\nd",e\r\n"x""",y,z\n1,2,3\r\n';
const oneByOne: string[][] = [];
const cs = new CsvStream(r => oneByOne.push(r));
for (const ch of tricky) cs.push(ch);
cs.end();
check('CSV read a character at a time = read whole (quotes and line ends split across chunks)',
  JSON.stringify(oneByOne) === JSON.stringify(parseCsv(tricky)) && oneByOne.length === 3 && oneByOne[0][1] === 'b, "c"\r\nd' && oneByOne[1][0] === 'x"',
  JSON.stringify(oneByOne));
const streamed = await bisArchiveEntries(await zipOf('speeches_2019.csv', csv), 'ECB', 2019);
check('archive streamed from the zip = rows read whole', JSON.stringify(streamed) === JSON.stringify(ecb));

// recorded edge calls: write-once rows, refused when malformed or before the first call
const call = { version: 'edge-v1', bank: 'FED', asOf: '2026-11-30', inputs: {}, calls: { 3: { market: { probs: { hike: 0.4, hold: 0.5, cut: 0.1 }, expectedBp: 54.1 }, board: null, voters: null }, 6: {} }, recordedAt: 'x' };
const ok = edgeCallRow(call, '2026-12-01');
check('a month-end call becomes one row keyed by version and date', 'row' in ok && ok.row.data_hash === 'edge-v1:2026-11-30' && ok.row.bank === 'FED' && !('recordedAt' in ok.row.result));
check('refused: not a month end, before the first call, not yet past',
  'error' in edgeCallRow({ ...call, asOf: '2026-11-29' }, '2026-12-01') && 'error' in edgeCallRow({ ...call, asOf: '2026-10-31' }, '2026-12-01') && 'error' in edgeCallRow({ ...call, asOf: '2026-11-30' }, '2026-11-30'));
check('refused: probabilities out of range', 'error' in edgeCallRow({ ...call, calls: { 3: { market: { probs: { hike: 2, hold: 0, cut: 0 }, expectedBp: 1 } } } }, '2026-12-01'));

console.log(`${pass}/${total} passed`); if (pass !== total) Deno.exit(1);
