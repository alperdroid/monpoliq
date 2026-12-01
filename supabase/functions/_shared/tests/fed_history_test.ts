// Run: deno run --allow-read supabase/functions/_shared/tests/fed_history_test.ts
import { parseFedSpeechPage, fomcDatesFrom, fomcMeetingDocs, isFomcStatementText, fedSpeechesUrl, minutesReleaseDates, minutesReleaseFallback, minutesMeetingDate,
  parseFedTestimonyPage, parseFedTestimonyFeed, testimonySpeaker, fedTestimonyUrl } from '../fed-history.ts';

let pass = 0, total = 0;
const check = (name: string, ok: boolean, detail = '') => { total++; pass += +ok; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ' | ' + detail : ''}`); };

// As served by www.federalreserve.gov/newsevents/2019-speeches.htm
const page = `<div class="row"><div class="col-xs-3 col-md-2 eventlist__time">
  <time>10/8/2019</time></div><div class="col-xs-9 col-md-10 eventlist__event">
  <p><a href="/newsevents/speech/powell20191008a.htm"><em>Data-Dependent Monetary Policy in an Evolving Economy</em></a></p>
  <p class="news__speaker">Chair Jerome H. Powell</p><p>At the NABE annual meeting, Denver, Colorado</p></div></div>
<div class="row"><div class="col-xs-3 col-md-2 eventlist__time"><time>11/14/2019</time></div><div class="col-xs-9 col-md-10 eventlist__event">
  <p><a href="/newsevents/speech/clarida20191114a.htm"><em>The Federal Reserve&#8217;s Review of Its Monetary Policy Strategy</em></a></p>
  <p><a class='watchLive' href="https://www.cato.org/live"><span class="icon-label">Watch Live</span></a></p>
  <p class="news__speaker">Vice Chair Richard H. Clarida</p></div></div>
<div class="row"><div class="col-xs-3 col-md-2 eventlist__time"><time>12/2/2019</time></div><div class="col-xs-9 col-md-10 eventlist__event">
  <p><a href="/newsevents/speech/bowman20191202a.htm"><em>Community Banking &amp; Rural America</em></a></p>
  <p class="news__speaker">Governor Michelle W. Bowman</p></div></div>`;
const sp = parseFedSpeechPage(page);
check('speeches: three, oldest first, absolute URLs', sp.length === 3 && sp[0].url === 'https://www.federalreserve.gov/newsevents/speech/powell20191008a.htm');
check('speeches: live RSS title "Surname, Title", entities decoded', sp[0].title === 'Powell, Data-Dependent Monetary Policy in an Evolving Economy'
  && sp[1].title === 'Clarida, The Federal Reserve’s Review of Its Monetary Policy Strategy' && sp[2].title === 'Bowman, Community Banking & Rural America', JSON.stringify(sp.map(s => s.title)));
check('speeches: date from the URL, live source label', sp[0].date === '2019-10-08' && sp[2].date === '2019-12-02' && sp.every(s => s.source === 'Fed Speech' && s.kind === 'speech'));
check('speeches: "Watch Live" links are not speeches', !sp.some(s => /cato/.test(s.url)));

const hist = `<a href="/newsevents/pressreleases/monetary20200315a.htm">Statement</a> <a href="/newsevents/pressreleases/monetary20200129a.htm">Statement</a> <a href="/newsevents/pressreleases/monetary20200315a.htm">HTML</a>`;
check('FOMC dates: unique, sorted', JSON.stringify(fomcDatesFrom(hist)) === '["20200129","20200315"]');

const docs = fomcMeetingDocs('20200315');
check('meeting docs: live titles, sources and URLs', docs.length === 3
  && docs[0].title === 'FOMC Statement — 03/15/2020' && docs[0].source === 'FOMC Statement' && docs[0].url.endsWith('/newsevents/pressreleases/monetary20200315a.htm')
  && docs[1].title === 'FOMC Minutes — 03/15/2020' && docs[1].url.endsWith('/monetarypolicy/fomcminutes20200315.htm')
  && docs[2].title === 'FOMC Press Conference Transcript — 03/15/2020' && docs[2].source === 'FOMC Press Conf'
  && docs[2].url.endsWith('/mediacenter/files/FOMCpresconf20200315.pdf') && !!docs[2].altUrl?.endsWith('/monetarypolicy/fomcpressconf20200315.htm'));
check('meeting docs: statement and press conference dated by the decision', docs[0].date === '2020-03-15' && docs[2].date === '2020-03-15');
check('meeting docs: minutes dated at release, three weeks on unless a page states the day', docs[1].date === '2020-04-05'
  && fomcMeetingDocs('20200315', '2020-04-08')[1].date === '2020-04-08', docs[1].date);

// fomccalendars.htm states the release after the link; the historical pages state it before
const calendars = `<div>January 27-28 Minutes: <a href="/monetarypolicy/fomcminutes20260128.htm">HTML</a> (Released February 18, 2026)</div>
<div>March 17-18* Statement: <a href="/newsevents/pressreleases/monetary20260318a.htm">HTML</a> Minutes: <a href="/monetarypolicy/fomcminutes20260318.htm">HTML</a> (Released April 08, 2026)</div>`;
const historical = `<p> Minutes (Released February 20, 2019):<br> <a href="/monetarypolicy/fomcminutes20190130.htm">HTML</a> | <a href="/monetarypolicy/files/fomcminutes20190130.pdf">PDF</a></p>`;
const rel = { ...minutesReleaseDates(calendars), ...minutesReleaseDates(historical) };
check('release dates: read after the link and before it', rel['20260128'] === '2026-02-18' && rel['20260318'] === '2026-04-08' && rel['20190130'] === '2019-02-20' && Object.keys(rel).length === 3, JSON.stringify(rel));
check('release dates: never a neighbouring meeting\'s (the March link sits near February\'s date)', rel['20260318'] !== '2026-02-18');
check('fallback: three weeks after the decision', minutesReleaseFallback('20260916') === '2026-10-07');
check('a minutes row\'s meeting: from the URL, else the title', minutesMeetingDate({ url: 'https://www.federalreserve.gov/monetarypolicy/fomcminutes20260916.htm' }) === '2026-09-16'
  && minutesMeetingDate({ title: 'FOMC Minutes — 07/29/2026' }) === '2026-07-29' && minutesMeetingDate({ title: 'Something else' }) === null);

check('statement check: a policy statement records the vote', isFomcStatementText('The Committee decided to lower the target range. Voting for the FOMC monetary policy action were Jerome H. Powell, Chair;')
  && isFomcStatementText('Voting for the monetary policy action were Jerome H. Powell') && isFomcStatementText('Voting for this action were Jerome H. Powell'));
check('statement check: unscheduled notation votes count (23 Mar 2020)', isFomcStatementText('Voting (by notation) for the monetary policy action were Jerome H. Powell, Chair;'));
check('statement check: an implementation note is not a statement (11 Oct 2019)', !isFomcStatementText('the Committee approved by notation vote completed on October 11, 2019 the following steps'));
check('statement check: a facility announcement is not a statement', !isFomcStatementText('The Federal Reserve on Tuesday announced the establishment of a temporary repurchase agreement facility for foreign and international monetary authorities'));
check('year page URL', fedSpeechesUrl(2019) === 'https://www.federalreserve.gov/newsevents/2019-speeches.htm');

// Board testimony, as served by /newsevents/2022-testimony.htm: Board members only, "Name: Title"
const testimony = `<time>3/2/2022</time></div><div class="eventlist__event"><p><a href="/newsevents/testimony/powell20220302a.htm"><em>Semiannual Monetary Policy Report to the Congress</em></a></p>
  <p class="news__speaker">Chair Pro Tempore Jerome H. Powell</p><p>Before the Committee on Financial Services</p></div>
<time>11/20/2019</time></div><div class="eventlist__event"><p><a href="/newsevents/testimony/lindo20191120a.htm"><em>Minority Depository Institutions</em></a></p>
  <p class="news__speaker">Arthur Lindo, Deputy Director, Division of Supervision and Regulation</p></div>
<time>11/15/2022</time></div><div class="eventlist__event"><p><a href="/newsevents/testimony/barr20221115a.htm"><em>Supervision and Regulation</em></a></p>
  <p class="news__speaker">Vice Chair for Supervision Michael S. Barr</p></div>`;
const tm = parseFedTestimonyPage(testimony);
check('testimony: Board members kept as "Name: Title", staff left out', tm.length === 2 && tm[0].title === 'Jerome H. Powell: Semiannual Monetary Policy Report to the Congress'
  && tm[0].date === '2022-03-02' && tm[0].source === 'Fed Testimony' && tm[1].title === 'Michael S. Barr: Supervision and Regulation', JSON.stringify(tm.map(t => t.title)));
const feed = `<item><title><![CDATA[Warsh, Semiannual Monetary Policy Report to the Congress]]></title><link><![CDATA[https://www.federalreserve.gov/newsevents/testimony/warsh20260714a.htm]]></link></item>
<item><title><![CDATA[Guynn, Innovation]]></title><link><![CDATA[https://www.federalreserve.gov/newsevents/testimony/guynn20260326a.htm]]></link></item>`;
const fd = parseFedTestimonyFeed(feed);
check('testimony feed (this year): date from the URL, title without the surname', fd.length === 2 && fd[0].date === '2026-07-14' && fd[0].title === 'Semiannual Monetary Policy Report to the Congress');
check('testimony page: a Board member (bio link) is named, staff are not',
  testimonySpeaker('<p class="speaker">\n <a href="/aboutthefed/bios/board/warsh.htm">Chairman Kevin Warsh</a></p>') === 'Kevin Warsh'
  && testimonySpeaker('<p class="speaker">\n Mark Guynn, Senior Associate Director</p>') === null
  && fedTestimonyUrl(2019) === 'https://www.federalreserve.gov/newsevents/2019-testimony.htm');

console.log(`${pass}/${total} passed`); if (pass !== total) Deno.exit(1);
