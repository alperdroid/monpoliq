// Run: deno run --allow-read supabase/functions/_shared/tests/speaker_calibration_test.ts
import { rawScoreOf, baselinesFrom, calibrateItem } from '../speaker-calibration.ts';

let pass = 0, total = 0;
const check = (name: string, ok: boolean) => { total++; pass += +ok; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`); };

check('raw score of a calibrated row', rawScoreOf(0.3, { raw_score: 0.5, calibrated_score: 0.3 }) === 0.5);
check('a row rescored since calibration keeps its own score', rawScoreOf(0.42, { raw_score: 0.5, calibrated_score: 0.3 }) === 0.42);
check('uncalibrated row', rawScoreOf(0.2, {}) === 0.2 && rawScoreOf(0.2, null) === 0.2);

const rows = [0.4, 0.5, 0.6, 0.5].map((raw, i) => ({ title: `Isabel Schnabel: speech ${i}`, raw }))
  .concat([{ title: 'Isabel Schnabel: ops', raw: -0.9, relevance: 'operational' } as any]);
const b = baselinesFrom(rows);
check('baseline from raw scores, operational excluded, n ≥ 4', b.get('isabel schnabel')?.mean === 0.5 && b.get('isabel schnabel')?.n === 4);
check('thin speakers get no baseline', baselinesFrom(rows.slice(0, 3)).size === 0);

const it = calibrateItem({ bank: 'ECB', source: 'ECB Press', item_date: '2026-11-01', title: 'Isabel Schnabel: new', is_statistical: false,
  net_score: 0.5, label: 'hawkish', reasons: [], policy_dimensions: {} }, b);
check('a hawk at her usual level is pulled toward neutral', it.net_score < 0.5 && (it.policy_dimensions as any).raw_score === 0.5);

console.log(`${pass}/${total} passed`); if (pass !== total) Deno.exit(1);
