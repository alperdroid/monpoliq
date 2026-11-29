// Run: deno run --allow-read supabase/functions/_shared/tests/text_signals_test.ts
import { statementDelta, fomcVote, fomcDissents, splitFedPresser, splitEcbPresser, scorePresser, beigeBookText, sentenceKey } from '../text-signals.ts';

let pass = 0, total = 0;
const check = (name: string, ok: boolean, detail = '') => { total++; pass += +ok; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ' | ' + detail : ''}`); };

const prev = 'September 16, 2026 Federal Reserve issues FOMC statement For release at 2:00 p.m. EDT. Economic activity is expanding at a solid pace. Inflation remains elevated. The Committee decided to raise the target range for the federal funds rate by 1/4 percentage point to 3-3/4 to 4 percent. Today\'s policy action will support a timelier return to the Committee\'s 2 percent goal.';
const cur = 'October 28, 2026 Federal Reserve issues FOMC statement For release at 2:00 p.m. EDT. Economic activity is expanding at a strong pace. Inflation remains elevated. The Committee decided to maintain the target range for the federal funds rate at 3-3/4 to 4 percent. Voting against the monetary policy action were Lisa D. Cook and Beth M. Hammack, who preferred to raise the target range for the federal funds rate by 1/4 percentage point at this meeting.';

const d = statementDelta(prev, cur);
check('delta: dateline and release time ignored', !d.added.some(s => /issues FOMC statement|For release/i.test(s)));
check('delta: unchanged sentence not counted', !d.added.some(s => s.startsWith('Inflation remains elevated')));
check('delta: wording change found', d.added.some(s => /strong pace/.test(s)) && d.removed.some(s => /solid pace/.test(s)));
check('sentence key ignores case, spacing and quote style', sentenceKey('Today’s  Policy action .') === sentenceKey("today's policy action."));

const v = fomcVote(cur + ' The Committee approved the statement by a 10 – 2 vote.');
check('vote: tally, dissenters with initials, preference', v?.for === 10 && v?.against === 2 && v?.dissenters === 'Lisa Cook, Beth Hammack' && v?.preferred === 'hike', JSON.stringify(v));
check('vote: none in a statement without a vote', fomcVote('Inflation remains elevated.') === null);
const dec = fomcDissents('The Committee decided to lower the target range for the federal funds rate by 1/4 percentage point. Voting against this action were Stephen I. Miran, who preferred to lower the target range for the federal funds rate by 1/2 percentage point at this meeting; and Austan D. Goolsbee and Jeffrey R. Schmid, who preferred no change to the target range for the federal funds rate at this meeting. For media inquiries, call.');
check('dissents: two groups, opposite directions', dec.action === 'cut' && dec.dissents.length === 3
  && dec.dissents[0].name === 'Stephen Miran' && dec.dissents[0].preferred === 'larger cut' && dec.dissents[0].direction === 'dovish'
  && dec.dissents[2].name === 'Jeffrey Schmid' && dec.dissents[2].preferred === 'hold' && dec.dissents[2].direction === 'hawkish', JSON.stringify(dec));
const old = fomcDissents('the Committee decided to maintain the target range. Voting against the action was Esther L. George, who preferred at this meeting to raise the target range for the federal funds rate to 3/4 to 1 percent.');
const sep20 = fomcDissents('the Committee decided to keep the target range. Voting against the action were Robert S. Kaplan, who expects that it will be appropriate to maintain the current target range until the Committee is confident, but prefers that the Committee retain greater policy rate flexibility beyond that point; and Neel Kashkari, who prefers that the Committee indicate that it expects to maintain the current target range until core inflation has reached 2 percent on a sustained basis.');
check('dissents: wording-only directions (Sep 2020)', sep20.dissents.length === 2 && sep20.dissents[0].direction === 'hawkish' && sep20.dissents[1].direction === 'dovish', JSON.stringify(sep20.dissents.map(d => d.direction)));
check('dissents: older wording', old.dissents.length === 1 && old.dissents[0].name === 'Esther George' && old.dissents[0].direction === 'hawkish');

const fedText = 'Transcript of Chairman Warsh’s Press Conference CHAIRMAN WARSH. Good day. Inflation remains too high and we decided to maintain rates. MICHELLE SMITH. Colby. COLBY SMITH. Thank you. Will you hike in December? CHAIRMAN WARSH. We are prepared to raise rates further if inflation does not come down. MICHELLE SMITH. Steve. STEVE LIESMAN. Mr. Chairman, two questions. CHAIRMAN WARSH. Policy is well positioned.';
const fs = splitFedPresser(fedText);
check('Fed presser: prepared = chair\'s first segment', fs.prepared.startsWith('Good day.') && !/Colby/.test(fs.prepared));
check('Fed presser: answers = chair\'s later segments only', /prepared to raise/.test(fs.answers) && /well positioned/.test(fs.answers) && !/Will you hike/.test(fs.answers));
check('Fed presser: reporters counted, moderator not', fs.questions === 2, String(fs.questions));

const ecbHtml = '<div><a href="#qa">Jump to the transcript of the questions and answers</a><p>Good afternoon. The Governing Council today decided to keep rates unchanged.</p><p>We are now ready to take your questions.</p><p>* * *<a id="qa"></a></p><p><strong>Will you hike in December?</strong></p><p>We are data dependent and stand ready to act.</p><p><strong>Second question.</strong></p><p>Inflation risks are tilted to the upside.</p><h3>Related topics</h3><p>Footer text</p></div>';
const es = splitEcbPresser(ecbHtml);
check('ECB presser: statement before the qa anchor', /keep rates unchanged/.test(es.prepared) && !/data dependent/.test(es.prepared));
check('ECB presser: answers without questions or footer', /data dependent/.test(es.answers) && !/Will you hike/.test(es.answers) && !/Footer/.test(es.answers) && es.questions === 2);
check('presser scores: gap only when both scored', scorePresser({ prepared: '', answers: 'x', questions: 0 }).gap === null);

const bb = beigeBookText('<html><div id="article" class="col"><h3>Federal Reserve Bank of New York</h3><p>Economic activity in the Second District continued to increase slightly. Selling prices rose moderately.</p><div class=\'lastUpdate\'>Last Update: Nov 2026</div></div><footer>site</footer></html>');
check('Beige Book: article text without heading or page furniture', bb.startsWith('Economic activity in the Second District') && !/Last Update|site/.test(bb), bb.slice(0, 60));

console.log(`${pass}/${total} passed`); if (pass !== total) Deno.exit(1);
