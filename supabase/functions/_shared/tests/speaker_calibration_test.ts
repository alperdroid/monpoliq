// Run: deno run --allow-read supabase/functions/_shared/tests/speaker_calibration_test.ts
import { rawScoreOf, baselinesFrom, calibrateItem, speakerKey, pageStart, nextOffsetAfter } from '../speaker-calibration.ts';

let pass = 0, total = 0;
const check = (name: string, ok: boolean) => { total++; pass += +ok; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`); };

check('raw score of a calibrated row', rawScoreOf(0.3, { raw_score: 0.5, calibrated_score: 0.3 }) === 0.5);
check('a row rescored since calibration keeps its own score', rawScoreOf(0.42, { raw_score: 0.5, calibrated_score: 0.3 }) === 0.42);
check('uncalibrated row', rawScoreOf(0.2, {}) === 0.2 && rawScoreOf(0.2, null) === 0.2);

const rows = [0.4, 0.5, 0.6, 0.5].map((raw, i) => ({ title: `Isabel Schnabel: speech ${i}`, raw }))
  .concat([{ title: 'Isabel Schnabel: ops', raw: -0.9, relevance: 'operational' } as any]);
const b = baselinesFrom(rows);
check('baseline from raw scores, operational excluded, n ≥ 4', b.get('schnabel')?.mean === 0.5 && b.get('schnabel')?.n === 4);
check('thin speakers get no baseline', baselinesFrom(rows.slice(0, 3)).size === 0);

const it = calibrateItem({ bank: 'ECB', source: 'ECB Press', item_date: '2026-11-01', title: 'Isabel Schnabel: new', is_statistical: false,
  net_score: 0.5, label: 'hawkish', reasons: [], policy_dimensions: {} }, b);
check('a hawk at her usual level is pulled toward neutral', it.net_score < 0.5 && (it.policy_dimensions as any).raw_score === 0.5);

// One key per person, whatever the feed's title form
check('speaker: "Name: Title" (ECB, BIS, regional Fed sites)', speakerKey('Philip R. Lane: Climate change and monetary policy') === 'lane' && speakerKey('John C. Williams: The Economic Mixdown') === 'williams');
check('speaker: Fed Board "Surname, Title"', speakerKey('Waller, Opening Remarks', 'Fed Speech') === 'waller' && speakerKey('Bowman, Modernizing Banking Supervision: A Shared Agenda', 'Fed Speech') === 'bowman');
check('speaker: "… by Chair Powell on …"', speakerKey('Speech by Chair Powell on the economic outlook and monetary policy', 'fed_speech') === 'powell'
  && speakerKey('Opening remarks by Governor Christopher J. Waller at the conference') === 'waller');
check('speaker: several speakers → the first', speakerKey('Christine Lagarde, Luis de Guindos: Monetary policy statement') === 'lagarde');
check('speaker: "Surname, …" read only on Fed Board speeches', speakerKey('Inflation, growth and the outlook', 'ECB Press') === null);
check('speaker: statements and minutes have none', speakerKey('FOMC Statement — 10/28/2026', 'FOMC Statement') === null && speakerKey('ECB Monetary Policy Account — 10/08/2026') === null);
const mixed = baselinesFrom([
  { title: 'Speech by Chair Powell on the economic outlook', source: 'fed_speech', raw: 0.1 },
  { title: 'Powell, Economic Outlook', source: 'Fed Speech', raw: 0.2 },
  { title: 'Chair Powell: Opening remarks', raw: 0.3 },
  { title: 'Powell, Monetary Policy', source: 'Fed Speech', raw: 0.2 },
]);
check('baseline: one person under several title forms is one baseline', mixed.size === 1 && mixed.get('powell')?.n === 4);
const fedIt = calibrateItem({ bank: 'FED', source: 'Fed Speech', item_date: '2025-01-10', title: 'Powell, Outlook', is_statistical: false,
  net_score: 0.6, label: 'hawkish', reasons: [], policy_dimensions: {} }, mixed);
check('Fed Board speech is calibrated (chair weighting)', (fedIt.policy_dimensions as any).speaker === 'powell' && fedIt.net_score !== 0.6 && fedIt.net_score > 0.5);

check('speaker: Bundesbank feed items are the President\'s', speakerKey('“Turn the interest rate screw” | Interview with tagesschau.de', 'Bundesbank Speech') === 'nagel'
  && speakerKey('Joachim Nagel: Opening remarks', 'Member Speech (BIS)') === 'nagel');

// Paging a write whose list shrinks as rows are written (659 rows, 200 a call)
let left = 659, calls = 0, offset: number | null = 0;
while (offset != null && calls < 20) {
  const total = left, start = pageStart(true, offset), page = Math.max(0, Math.min(200, total - start));
  left -= page; calls++;
  offset = nextOffsetAfter(true, offset, 200, total, page);
}
check('apply paging reaches every row (no skipping ahead)', left === 0 && calls === 4);
check('apply paging stops when nothing could be written', nextOffsetAfter(true, 0, 200, 61, 0) === null);
check('dry-run paging walks the full list', nextOffsetAfter(false, 0, 200, 659, 0) === 200 && nextOffsetAfter(false, 600, 200, 659, 0) === null);

console.log(`${pass}/${total} passed`); if (pass !== total) Deno.exit(1);
