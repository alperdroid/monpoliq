// Run: deno run --allow-read supabase/functions/_shared/tests/speech_twins_test.ts
import { speechParts, speechTwins, twinKey, bodyKey, sameSpeech, urlCopies, type TwinRow } from '../speech-twins.ts';

let pass = 0, total = 0;
const check = (name: string, ok: boolean, detail = '') => { total++; pass += +ok; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ' | ' + detail : ''}`); };
let n = 0;
const row = (o: Partial<TwinRow>): TwinRow => ({ id: `r${++n}`, bank: 'FED', source: 'Fed Speech', item_date: '2026-11-23', title: '', net_score: 0.3, word_count: 2000, ...o });

// Dec 2026: Williams's speech from the New York Fed's site and from BIS, title in different case
const site = row({ source: 'Member Speech (Fed site)', title: 'John C. Williams: The Economic Mixdown', net_score: 0.615, word_count: 2826 });
const bis = row({ source: 'Member Speech (BIS)', title: 'John C. Williams: The economic mixdown', net_score: 0.695, word_count: 1970 });
check('one speech from two sources is one speech; the bank’s own (longer) copy stays', JSON.stringify(speechTwins([bis, site])) === JSON.stringify([bis.id]));
check('BIS without the period after the initial', speechTwins([site, row({ source: 'Member Speech (BIS)', title: 'John C Williams: The economic mixdown', word_count: 1970 })]).length === 1);
check('the Board’s "Surname, Title" and "Name: Title" testimony on the same day',
  speechTwins([row({ title: 'Bowman, Supervision and Regulation', item_date: '2026-02-26' }),
    row({ source: 'Fed Testimony', title: 'Michelle W. Bowman: Supervision and Regulation', item_date: '2026-02-26' })]).length === 1);
// the same text delivered again (Bowman 24 and 26 Sept 2024, 2,300 and 2,308 words): the first delivery stays
const b1 = row({ title: 'Bowman, Recent Views on Monetary Policy and the Economic Outlook', item_date: '2024-09-24', word_count: 2300 });
const b2 = row({ title: 'Bowman, Recent Views on Monetary Policy and the Economic Outlook', item_date: '2024-09-26', word_count: 2308 });
check('the same text again within 3 days: the first delivery stays', JSON.stringify(speechTwins([b2, b1])) === JSON.stringify([b2.id]));
check('more than 3 days apart: two speeches', speechTwins([b1, { ...b2, id: 'x', item_date: '2024-09-28' }]).length === 0);
// same title, the next day, a clearly different text (Lane, 23 and 24 Sept 2026: 3,106 and 3,830 words)
check('same title next day, different length: two speeches', speechTwins([
  row({ bank: 'ECB', source: 'ECB Press', title: 'Philip R. Lane: The Outlook for the Euro Area Economy', item_date: '2026-09-23', word_count: 3106 }),
  row({ bank: 'ECB', source: 'ECB Press', title: 'Philip R. Lane: The outlook for the euro area economy', item_date: '2026-09-24', word_count: 3830 })]).length === 0);
check('different speakers, same title and day: two speeches', speechTwins([
  row({ title: 'John C. Williams: Opening remarks at the conference' }), row({ title: 'Lorie K. Logan: Opening remarks at the conference' })]).length === 0);
check('other banks are apart', speechTwins([site, { ...bis, bank: 'ECB' }]).length === 0);
const unscored = row({ title: 'Cook, Commencement Address', item_date: '2023-05-13', net_score: 0, word_count: 2018 });
const later = row({ title: 'Cook, Commencement Address', item_date: '2023-05-15', net_score: 0.012, word_count: 1993 });
check('a scored copy stays over an unscored one', JSON.stringify(speechTwins([unscored, later])) === JSON.stringify([unscored.id]));
check('three copies leave one', speechTwins([site, bis, row({ source: 'Member Speech (BIS)', title: 'John C Williams:  The economic mixdown', word_count: 1970 })]).length === 2);
check('titles without a speaker are left to the URL pass', speechParts('ECB expands acceptance of DLT-based assets as eligible collateral') === null
  && speechTwins([row({ title: 'Federal Reserve issues FOMC statement' }), row({ title: 'Federal Reserve issues FOMC statement' })]).length === 0);
check('too short a title is not compared', speechParts('Bowman, Remarks') === null);
check('twinKey ignores case and punctuation, keeps the date',
  twinKey('John C. Williams: The Economic Mixdown', '2026-11-23') === twinKey('John C Williams: The economic mixdown', '2026-11-23')
  && twinKey('John C. Williams: The Economic Mixdown', '2026-11-24') !== twinKey('John C. Williams: The Economic Mixdown', '2026-11-23'));
check('a missing length never makes a near-date twin', !sameSpeech({ ...b1, word_count: 0 }, b2));

// a title without a speaker is a copy of the speaker's speech with that title that day (ECB, Lane, 25 Mar 2026)
const named = row({ bank: 'ECB', source: 'ECB Press', title: 'Philip R. Lane: The outlook for the euro area economy', item_date: '2026-03-25', word_count: 7853 });
const unnamed = row({ bank: 'ECB', source: 'ECB Press', title: 'The outlook for the euro area economy', item_date: '2026-03-25', word_count: 6534 });
check('an unnamed copy the same day is dropped, the named one stays', JSON.stringify(speechTwins([unnamed, named])) === JSON.stringify([unnamed.id]));
check('an unnamed title on another day is not a copy', speechTwins([named, { ...unnamed, item_date: '2026-03-26' }]).length === 0);
check('bodyKey of the unnamed title matches the named one’s', bodyKey(unnamed.title, unnamed.item_date) === bodyKey(named.title, named.item_date));
// one URL on two dates: FOMC minutes on the meeting day and on their release day
const mUrl = 'https://www.federalreserve.gov/monetarypolicy/fomcminutes20261028.htm';
const onMeeting = row({ source: 'FOMC Minutes', title: 'FOMC Minutes — 10/28/2026', item_date: '2026-10-28', url: mUrl, word_count: 6159 });
const onRelease = row({ source: 'FOMC Minutes', title: 'FOMC Minutes — 10/28/2026', item_date: '2026-11-18', url: mUrl.replace('https://www.', 'http://'), word_count: 6159 });
check('minutes stored twice keep the release date', JSON.stringify(urlCopies([onMeeting, onRelease])) === JSON.stringify([onMeeting.id]));
const pageA = row({ title: 'Waller, Outlook', item_date: '2026-03-02', url: 'https://example.org/s1' }), pageB = { ...pageA, id: 'pb', item_date: '2026-03-04' };
check('any other page stored on two dates keeps the first', JSON.stringify(urlCopies([pageB, pageA])) === JSON.stringify(['pb']));
check('the same URL on one date is left to the scrape’s own pass', urlCopies([pageA, { ...pageA, id: 'pc' }]).length === 0);

// the scrape uses it: the prune pass and every "already stored" check
const src = await Deno.readTextFile(new URL('../../sentiment-analysis/index.ts', import.meta.url));
const prune = src.slice(src.indexOf('async function pruneDuplicateComms'), src.indexOf('// ── Repair pass'));
check('the prune pass drops speech twins over the whole history', /speechTwins\(/.test(prune) && /offset=\$\{off\}/.test(prune));
check('the prune pass drops one URL stored on two dates', /urlCopies\(/.test(prune));
const redate = src.slice(src.indexOf('async function redateFomcMinutes'), src.indexOf('async function restoreStatLevels'));
check('redating deletes a meeting-day copy whose release-day row exists', /copy: onDay\.has/.test(redate) && /c\.copy\s*\n?\s*\? \{ method: 'DELETE'/.test(redate));
check('every feed checks isStored (speech key) before importing', (src.match(/isStored\(existing, /g) ?? []).length === 4
  && (src.match(/const newComms = [^\n]*!isStored\(existing, c\.title, c\.date\)/g) ?? []).length === 2);

console.log(`${pass}/${total} passed`); if (pass !== total) Deno.exit(1);
