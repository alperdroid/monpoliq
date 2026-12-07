// ─────────────────────────────────────────────────────────────────────────────
// Tone shifts in members' speeches, computed from the frozen scores (no AI). Replaced, Dec 2026 at the owner's request,
// an AI "contradiction detector" that read titles and scores and wrote its own explanations: it set a structural speech
// ("Made in Europe", competitiveness) against a monetary-policy one and called the difference a dovish turn.
//
// Only monetary-policy speeches count: not tagged macro-adjacent or operational by Layer 1, and at least MIN_POLICY_SHARE of
// the sentences the frozen scorer read are on the policy stance or inflation (its own dimension counts; Dec 2026 this kept
// "Navigating stormy waters: reflections on monetary policy" at 62% and left out "Made in Europe" at 9% and "Industrial
// policy - redux or renewal?" at 5%). Each speech is given to its member by the roster. Two kinds of flag, both judged against the member's own usual variation:
//   shift                a member's speech against their previous one: a change more than SHIFT_RATIO times the member's
//                        usual change between consecutive speeches (median, over all their speeches) and at least MIN_GAP
//   apart from colleagues the member's latest speech against the median of colleagues' speeches in the PEER_DAYS before
//                        it: a distance more than SHIFT_RATIO times the member's usual distance, and at least MIN_GAP
// Scores are of whole speeches: a flag can come from a change of subject as much as a change of view, which the panel says.
// ─────────────────────────────────────────────────────────────────────────────

import { speakerOf } from '@/data/committee-roster';
import type { Item } from '@/lib/edge-signals';

export const SHIFT_RATIO = 3;
export const MIN_GAP = 0.25;
export const WINDOW_DAYS = 90;
export const PEER_DAYS = 60;
export const MIN_POLICY_SHARE = 0.25;
const MIN_PAIRS = 5;
const DAY = 86400000;

export interface SpeechDoc { date: string; title: string; score: number; source: string; url?: string | null; sentence: string | null }
export interface SpeechShift {
  member: string;
  kind: 'shift' | 'apart';
  /** shift: the previous speech; apart: null (the colleagues' median is in `reference`). */
  earlier: SpeechDoc | null;
  later: SpeechDoc;
  /** shift: the previous speech's score; apart: the colleagues' median. */
  reference: number;
  /** For 'apart': how many colleagues' speeches the median is of. */
  peers?: number;
  change: number;
  /** The member's usual change (shift) or distance (apart), and whose: their own or, with too few speeches, the bank's. */
  usual: number;
  usualFrom: 'member' | 'bank';
  ratio: number;
}

type Dims = { relevance?: string; scoring_audit?: { frozen?: {
  evidence?: { hawkish?: string[]; dovish?: string[] }; n_sentences?: number; dimension_n?: Record<string, number> } } };
const dims = (i: Item) => ((i as unknown as { policy_dimensions?: Dims }).policy_dimensions ?? {});
/** Share of the sentences the frozen scorer read that are on the policy stance or inflation; null without its audit. */
export function policyShare(i: Item): number | null {
  const f = dims(i).scoring_audit?.frozen;
  if (!f?.n_sentences) return null;
  return ((f.dimension_n?.policy_stance ?? 0) + (f.dimension_n?.inflation_persistence ?? 0)) / f.n_sentences;
}
/** Monetary-policy material: not macro-adjacent or operational, and enough of it on policy or inflation (when audited). */
export const isPolicySpeech = (i: Item) => {
  const r = dims(i).relevance, share = policyShare(i);
  return (r == null || r === 'policy') && (share == null || share >= MIN_POLICY_SHARE);
};

/** The scorer's own most hawkish or most dovish sentence of a document, if it kept one. */
function topSentence(i: Item, side: 'hawkish' | 'dovish'): string | null {
  const ev = dims(i).scoring_audit?.frozen?.evidence?.[side]?.[0];
  if (ev) return ev;
  const reasons = (i as unknown as { reasons?: string[] }).reasons ?? [];
  const m = reasons.join(' ').match(new RegExp(`most ${side}: "([^"]+)`));
  return m ? m[1] : null;
}
const doc = (i: Item, side: 'hawkish' | 'dovish'): SpeechDoc => ({
  date: i.item_date, title: i.title, score: Math.round(i.net_score * 1000) / 1000, source: i.source,
  url: (i as unknown as { url?: string | null }).url ?? null, sentence: topSentence(i, side),
});
const median = (xs: number[]) => { if (!xs.length) return NaN; const s = [...xs].sort((a, b) => a - b), k = Math.floor(s.length / 2); return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2; };
const r3 = (x: number) => Math.round(x * 1000) / 1000;

export function speechShifts(items: Item[], bank: 'FED' | 'ECB', today: string): { shifts: SpeechShift[]; speeches: number; members: number } {
  const byMember = new Map<string, Item[]>();
  for (const i of items) {
    if (i.bank !== bank || i.is_statistical || Math.abs(i.net_score) < 0.001 || !isPolicySpeech(i) || i.item_date > today) continue;
    const m = speakerOf(i.title, bank, i.item_date);
    if (!m) continue;
    const arr = byMember.get(m.name) ?? [];
    arr.push(i);
    byMember.set(m.name, arr);
  }
  for (const arr of byMember.values()) arr.sort((a, b) => a.item_date.localeCompare(b.item_date));
  const all = [...byMember.entries()].flatMap(([name, arr]) => arr.map(i => ({ name, i })));
  const from = new Date(new Date(today + 'T00:00:00Z').getTime() - WINDOW_DAYS * DAY).toISOString().slice(0, 10);

  // usual change between consecutive speeches, and usual distance from colleagues: each member's own, else the bank's
  const steps = new Map<string, number[]>(), dists = new Map<string, number[]>();
  const peerMedian = (name: string, date: string) => {
    const start = new Date(new Date(date + 'T00:00:00Z').getTime() - PEER_DAYS * DAY).toISOString().slice(0, 10);
    const xs = all.filter(x => x.name !== name && x.i.item_date >= start && x.i.item_date < date).map(x => x.i.net_score);
    return xs.length >= 3 ? { value: median(xs), n: xs.length } : null;
  };
  for (const [name, arr] of byMember) {
    steps.set(name, arr.slice(1).map((i, k) => Math.abs(i.net_score - arr[k].net_score)));
    dists.set(name, arr.flatMap(i => { const p = peerMedian(name, i.item_date); return p ? [Math.abs(i.net_score - p.value)] : []; }));
  }
  const bankStep = median([...steps.values()].flat()), bankDist = median([...dists.values()].flat());
  const usual = (xs: number[] | undefined, fallback: number) =>
    (xs && xs.length >= MIN_PAIRS ? { v: median(xs), from: 'member' as const } : { v: fallback, from: 'bank' as const });

  const shifts: SpeechShift[] = [];
  for (const [name, arr] of byMember) {
    const recent = arr.filter(i => i.item_date >= from);
    if (!recent.length) continue;
    const u = usual(steps.get(name), bankStep);
    for (const i of recent) {
      const k = arr.indexOf(i);
      if (k < 1 || !(u.v > 0)) continue;
      const prev = arr[k - 1], change = i.net_score - prev.net_score;
      if (Math.abs(change) >= MIN_GAP && Math.abs(change) > SHIFT_RATIO * u.v) {
        const side = change > 0 ? 'hawkish' : 'dovish';
        shifts.push({ member: name, kind: 'shift', earlier: doc(prev, side === 'hawkish' ? 'dovish' : 'hawkish'), later: doc(i, side),
          reference: r3(prev.net_score), change: r3(change), usual: r3(u.v), usualFrom: u.from, ratio: Math.round((Math.abs(change) / u.v) * 10) / 10 });
      }
    }
    const last = recent[recent.length - 1], p = peerMedian(name, last.item_date), d = usual(dists.get(name), bankDist);
    if (p && d.v > 0) {
      const gap = last.net_score - p.value;
      if (Math.abs(gap) >= MIN_GAP && Math.abs(gap) > SHIFT_RATIO * d.v) {
        shifts.push({ member: name, kind: 'apart', earlier: null, later: doc(last, gap > 0 ? 'hawkish' : 'dovish'), reference: r3(p.value),
          peers: p.n, change: r3(gap), usual: r3(d.v), usualFrom: d.from, ratio: Math.round((Math.abs(gap) / d.v) * 10) / 10 });
      }
    }
  }
  shifts.sort((a, b) => b.later.date.localeCompare(a.later.date) || b.ratio - a.ratio);
  return { shifts, speeches: all.filter(x => x.i.item_date >= from).length, members: [...byMember.values()].filter(a => a.some(i => i.item_date >= from)).length };
}
