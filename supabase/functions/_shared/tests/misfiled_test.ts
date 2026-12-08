// Run: deno run --allow-read supabase/functions/_shared/tests/misfiled_test.ts
import { nonVotingActing, classifyMember, type BisItem } from '../member-sources.ts';
import { KNOWN_MODES } from '../modes.ts';

let pass = 0, total = 0;
const check = (name: string, ok: boolean, detail = '') => { total++; pass += +ok; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ' | ' + detail : ''}`); };

// acting governors: the BIS calls both "Acting Governor of …"; only one had a vote at the ECB
const item = (speaker: string, description: string): BisItem => ({ title: 't', speaker, description, url: 'u', pdf: null, published: '2024-07-05', delivered: null });
const delgado = classifyMember(item('Margarita Delgado', 'Speech by Ms Margarita Delgado, Acting Governor of the Bank of Spain, at the 3rd Conference on the Spanish Economy, Santander, 5 July 2024.'))!;
check('the BIS reads an acting governor as a governor', delgado?.bank === 'ECB' && delgado.group === 'ncb_governor', JSON.stringify(delgado?.institution));
check('Delgado (Banco de España, Jun–Sep 2024) had no vote: not a rate-setter', nonVotingActing(delgado, '2024-07-05') && nonVotingActing({ speaker: 'Margarita Delgado' }, '2024-06-11'));
check('outside the acting period the rule does not apply', !nonVotingActing({ speaker: 'Margarita Delgado' }, '2024-09-06') && !nonVotingActing({ speaker: 'Margarita Delgado' }, '2024-06-10'));
check('Donnery (Central Bank of Ireland, 2019) held the governor’s powers: counts', !nonVotingActing({ speaker: 'Sharon Donnery', institution: 'Central Bank of Ireland' }, '2019-07-22'));

const src = await Deno.readTextFile(new URL('../../sentiment-analysis/index.ts', import.meta.url));
const bis = await Deno.readTextFile(new URL('../bis-history.ts', import.meta.url));
check('both BIS paths leave non-voting acting governors out', /if \(nonVotingActing\(m, date\)\) continue;/.test(src) && /nonVotingActing\(m, date\)\) return \{ skip:/.test(bis));
check('the ECB’s "New data release" notices go to the data channel at import', /\/\^new data release\\b\/i,/.test(src));
const mode = src.slice(src.indexOf('async function fixMisfiled'), src.indexOf('async function restoreStatLevels'));
check('fix-misfiled is known and admin-only', (KNOWN_MODES as readonly string[]).includes('fix-misfiled') && /\['repair-transcripts', 'fix-misfiled',/.test(src));
check('it writes only with apply, moves surveys at 0 with the old score kept', /if \(apply\) \{/.test(mode) && /is_statistical: true, net_score: 0/.test(mode) && /previous: \{ net_score:/.test(mode));
check('it removes only BIS speeches by a non-voting acting governor', /r\.source === 'Member Speech \(BIS\)' && nonVotingActing/.test(mode));

console.log(`${pass}/${total} passed`); if (pass !== total) Deno.exit(1);
