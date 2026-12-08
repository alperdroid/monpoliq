// Run: deno run --allow-read supabase/functions/_shared/tests/ecb_history_test.ts
import { parseEcbIndex, titleKey, decodeHtml, ecbIndexUrl, boardMemberOn, titleSpeaker, parseSpeechCsvLine, speechTitle, speechesOfYear, isEnglishText, ECB_UNLISTED_DECISIONS } from '../ecb-history.ts';

let pass = 0, total = 0;
const check = (name: string, ok: boolean, detail = '') => { total++; pass += +ok; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ' | ' + detail : ''}`); };

// Snippets as served by www.ecb.europa.eu index_include pages
const speeches = `<dl><dt isoDate="2021-12-10"><div class="date">10 December 2021</div></dt><dd><div class="title"><a href="/press/key/date/2021/html/ecb.sp211210~09b6887f8b.en.html"  >Fabio Panetta:&nbsp;The present and future of money in the digital age</a></div><div class="subtitle">Lecture by Fabio Panetta</div><div class="ecb-langSelector"><span class="offeredLanguage"><a  class='arrow' lang="en" href="/press/key/date/2021/html/ecb.sp211210~09b6887f8b.en.html"><span class="ecb-full">English</span></a></span><div class="otherlang"><a lang="it" href="/press/key/date/2021/html/ecb.sp211210~09b6887f8b.it.html">IT</a></div></div></dd><dt isoDate="2021-12-08"><div class="date">8 December 2021</div></dt><dd><div class="title"><a href="/press/key/date/2021/html/ecb.sp211208_2~97c82f5cfb.en.html"  >Isabel Schnabel:&nbsp;Monetary policy and financial stability</a></div><div class='accordion'><div class="content-box"><dl><dt isoDate="2021-12-08"><div class="date">8 December 2021</div></dt><dd><div class="title"><a href="/press/key/date/2021/html/ecb.sp211208_2_annex~169af701b5.en.pdf?518c8300"  >Slides</a></div></dd></dl></div></div></dd><dt isoDate="2021-11-30"><div class="date">30 November 2021</div></dt><dd><div class="title"><a href="/press/key/date/2021/html/ecb.sp211130~1a2b3c4d5e.en.pdf"  >Christine Lagarde:&nbsp;Europe&#039;s recovery &amp; the road ahead</a></div></dd></dl>`;
const sp = parseEcbIndex(speeches, 'speeches');
check('speeches: three documents, annex slides left out', sp.length === 3 && !sp.some(e => /annex/.test(e.url)), JSON.stringify(sp.map(e => e.url.slice(-30))));
check('speeches: oldest first, absolute URL, live source label', sp[0].date === '2021-11-30' && sp[0].url.startsWith('https://www.ecb.europa.eu/press/key/') && sp[0].source === 'ECB Press');
check('speeches: title as in the RSS ("Speaker: Title"), entities decoded', sp[2].title === 'Fabio Panetta: The present and future of money in the digital age' && sp[0].title === "Christine Lagarde: Europe's recovery & the road ahead", sp[0].title);

const statements = `<dt isoDate="2023-12-14"><div class="date">14 December 2023</div></dt><dd><div class="title"><a href="/press/press_conference/monetary-policy-statement/2023/html/ecb.is231214~df8627de60.en.html"  >Christine Lagarde, Luis de Guindos:&nbsp;Monetary policy statement (with Q&A)</a></div></dd><dt isoDate="2023-12-14"><div class="date">14 December 2023</div></dt><dd><div class="title"><a href="/press/pressconf/shared/pdf/ecb.ds231214~cbcff0882a.en.pdf"  >Combined monetary policy decisions and statement</a></div></dd><dt isoDate="2023-12-14"><div class="date">14 December 2023</div></dt><dd><div class="title"><a href="/press/pr/date/2023/html/ecb.mp231214~9846e62f62.en.html"  >Monetary policy decisions</a></div></dd>`;
const st = parseEcbIndex(statements, 'statements');
check('statements: only the ecb.is page, with the live title', st.length === 1 && st[0].title === 'ECB Monetary Policy Press Conference — 12/14/2023' && st[0].source === 'ECB Press Conf', JSON.stringify(st));
const dec = parseEcbIndex(statements, 'decisions');
check('decisions: the ecb.mp press release only, as a decision document', dec.length === 1 && dec[0].title === 'Monetary policy decisions' && dec[0].date === '2023-12-14' && dec[0].source === 'ECB Press');

const accounts = `<dt isoDate="2019-11-21"><div class="date">21 November 2019</div></dt><dd><div class="title"><a href="/press/accounts/2019/html/ecb.mg191121~b1d36734d7.en.html"  >Account of the monetary policy meeting</a></div></dd>`;
const ac = parseEcbIndex(accounts, 'accounts');
check('accounts: live title and date from the document id', ac.length === 1 && ac[0].title === 'ECB Monetary Policy Account — 11/21/2019' && ac[0].date === '2019-11-21' && ac[0].source === 'ECB Monetary Policy Accounts');

const interviews = `<dt isoDate="2019-12-16"><div class="date">16 December 2019</div></dt><dd><div class="title"><a href="/press/inter/date/2019/html/ecb.in191216_1~bb222205e4.en.html"  >Benoît Cœuré:&nbsp;Interview with Libération</a></div></dd>`;
check('interviews: speaker and outlet', parseEcbIndex(interviews, 'interviews')[0]?.title === 'Benoît Cœuré: Interview with Libération');
check('wrong kind finds nothing', parseEcbIndex(interviews, 'speeches').length === 0);
// before spring 2017 the documents had no "ecb." prefix (is170119.en.html): the parser missed them until Dec 2026
const early = `<dt isoDate="2017-01-19"><div class="date">19 January 2017</div></dt><dd><div class="title"><a href="/press/press_conference/monetary-policy-statement/2017/html/is170119.en.html">Mario Draghi, Vítor Constâncio: Introductory statement to the press conference (with Q&amp;A)</a></div></dd><dt isoDate="2017-01-12"><div class="date">12 January 2017</div></dt><dd><div class="title"><a href="/press/accounts/2017/html/mg170112.en.html">Account of the monetary policy meeting</a></div></dd>`;
const est = parseEcbIndex(early, 'statements'), eac = parseEcbIndex(early, 'accounts');
check('early 2017: press conference and account without the ecb. prefix', est.length === 1 && est[0].date === '2017-01-19' && est[0].title === 'ECB Monetary Policy Press Conference — 01/19/2017'
  && eac.length === 1 && eac[0].date === '2017-01-12', JSON.stringify([est, eac]));
check('early 2017: a decision the decisions page leaves out is known', ECB_UNLISTED_DECISIONS.map(e => e.date).join() === '2017-01-19,2017-03-09'
  && ECB_UNLISTED_DECISIONS.every(e => e.kind === 'decisions' && e.title === 'Monetary policy decisions' && /pr17\d{4}\.en\.html$/.test(e.url)));

check('title key ignores entities, punctuation and case', titleKey('Christine Lagarde: A warning from Europe&#039;s hot summer') === titleKey("christine lagarde  a warning from Europe’s hot summer"));
check('decodeHtml strips tags and nbsp', decodeHtml('<b>A</b>&nbsp;&amp;&nbsp;B') === 'A & B');
check('index URL', ecbIndexUrl('accounts', 2019) === 'https://www.ecb.europa.eu/press/accounts/2019/html/index_include.en.html');

// Executive Board on the date
check('board: Draghi in 2019, not after he left', boardMemberOn('Mario Draghi', '2019-10-24') === 'Mario Draghi' && boardMemberOn('Mario Draghi', '2019-11-05') === null);
check('board: Panetta on the Board 2020–Oct 2023 only', boardMemberOn('Fabio Panetta', '2021-12-10') === 'Fabio Panetta' && boardMemberOn('Fabio Panetta', '2024-02-01') === null);
check('board: Supervisory Board chair is not a rate-setter', boardMemberOn('Andrea Enria', '2021-05-01') === null && boardMemberOn('Claudia Buch', '2025-03-01') === null);
check('board: accents and middle initials', boardMemberOn('Benoît Cœuré', '2019-12-16') === 'Benoît Cœuré' && boardMemberOn('Philip R. Lane', '2025-01-10') === 'Philip Lane');
check('board: speaker part of a title only', titleSpeaker('Isabel Schnabel: Why Draghi was right') === 'Isabel Schnabel' && boardMemberOn(titleSpeaker('Isabel Schnabel: Why Draghi was right'), '2025-01-01') === 'Isabel Schnabel');

// The ECB speeches dataset
const row = parseSpeechCsvLine('2025-03-12|Christine Lagarde,Philip R. Lane|Inflation &amp; growth|Speech by Christine Lagarde|  SPEECH Inflation a|b remains  ');
check('csv: fields, entities, a pipe inside the text kept', row?.date === '2025-03-12' && row.title === 'Inflation & growth' && row.contents === 'SPEECH Inflation a|b remains', JSON.stringify(row));
check('csv: live title for several speakers', speechTitle(row!) === 'Christine Lagarde, Philip R. Lane: Inflation & growth' && speechTitle({ speakers: '', title: 'Panel' }) === 'Panel');
check('csv: header and junk rows ignored', parseSpeechCsvLine('date|speakers|title|subtitle|contents') === null);
const csv = 'date|speakers|title|subtitle|contents\n2026-01-05|A|t1|s|x\n2025-12-01|B|t2|s|y\r\n2025-02-01|C|t3|s|z\n2024-12-31|D|t4|s|w\n2024-01-01|E|t5|s|v\n';
const stream = (text: string) => new ReadableStream<Uint8Array>({ start(c) { const b = new TextEncoder().encode(text); c.enqueue(b.slice(0, 37)); c.enqueue(b.slice(37)); c.close(); } });
const y25 = await speechesOfYear(stream(csv), 2025);
check('csv: one year from the stream, across chunk boundaries', y25.length === 2 && y25[0].title === 't2' && y25[1].contents === 'z', JSON.stringify(y25.map(s => s.title)));

// Language: the frozen scorer reads English only
const en = 'Inflation in the euro area has come down from its peak, but the path ahead is uncertain. We will ensure that inflation returns to our two per cent target in a timely manner, and our decisions will be based on the incoming data. The labour market has been resilient and wages are growing at a pace that is consistent with that outlook. ';
const de = 'Die Inflation im Euroraum ist von ihrem Höhepunkt zurückgegangen, aber der weitere Weg ist unsicher. Wir werden sicherstellen, dass die Inflation zeitnah zu unserem Ziel von zwei Prozent zurückkehrt, und unsere Entscheidungen werden auf den eingehenden Daten beruhen. Der Arbeitsmarkt hat sich als robust erwiesen. ';
const fr = "L'inflation dans la zone euro a reculé par rapport à son pic, mais la trajectoire reste incertaine. Nous veillerons à ce que l'inflation revienne à notre objectif de deux pour cent en temps voulu, et nos décisions seront fondées sur les données disponibles. Le marché du travail est resté solide. ";
check('language: English speech kept', isEnglishText(en.repeat(2)));
check('language: German and French speeches left out', !isEnglishText(de.repeat(2)) && !isEnglishText(fr.repeat(2)));
check('language: too short to tell', !isEnglishText('The euro area.'));

console.log(`${pass}/${total} passed`); if (pass !== total) Deno.exit(1);
