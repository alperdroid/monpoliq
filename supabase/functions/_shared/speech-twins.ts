// ─────────────────────────────────────────────────────────────────────────────
// Speech twins: the same speech stored twice, which the index then counted twice (Dec 2026: Williams's "The Economic
// Mixdown" from the New York Fed's site and "The economic mixdown" from BIS). The scrape's duplicate pass keys rows by
// URL, so copies on two sites, or one speech the Board publishes as both testimony and a speech, were never grouped.
//
// Two rows are the same speech when they have the same bank, the same speaker (surname, from "Name: Title" or the Fed
// Board's "Surname, Title") and the same title (case, punctuation and spacing ignored), and either
//   - the same date: one speech published by two sources (texts can differ in length: BIS drops footnotes), or
//   - dates at most TWIN_DAYS apart with text lengths within TWIN_WORDS: the same text delivered again (e.g. Bowman
//     24 and 26 Sept 2024, 2,300 and 2,308 words, the same score).
// Same title, near date and a clearly different length is a different speech and stays (Lane's "The outlook for the euro
// area economy", 23 and 24 Sept 2026, 3,106 and 3,830 words). Titles without a speaker are left to the URL pass.
// The row kept: a scored one over an unscored one; on the same date the more binding document (testimony over speech),
// then the longer text (the bank's own copy over BIS's); on different dates the first delivery.
// ─────────────────────────────────────────────────────────────────────────────

import { documentTier } from './scoring-weights.ts';

export const TWIN_DAYS = 3;
export const TWIN_WORDS = 0.10;

export interface TwinRow {
  id: string; bank: string; source: string; item_date: string; title: string;
  net_score: number; word_count: number;
}

const norm = (t: string) => t.toLowerCase()
  .replace(/&amp;/g, '&').replace(/&#x27;|&#39;|’|‘/g, "'")
  .replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();

/** Speaker surname and title body, or null when the title names no speaker or the body is too short to compare. */
export function speechParts(title: string): { who: string; body: string } | null {
  let m = title.match(/^([^:]{3,60}):\s+(.+)$/);
  let who = '', body = '';
  if (m) { who = norm(m[1]).split(' ').pop() ?? ''; body = norm(m[2]); }
  else if ((m = title.match(/^([A-Z][\p{L}'-]+),\s+(.+)$/u))) { who = norm(m[1]); body = norm(m[2]); }
  return who && body.length >= 8 ? { who, body } : null;
}

/** Key of a speech on a day: lets a feed skip a copy of a speech already stored from another source. */
export function twinKey(title: string, date: string): string | null {
  const p = speechParts(title);
  return p ? `twin:${p.who}|${p.body}|${date}` : null;
}

const DAY = 86400000;
const days = (a: string, b: string) => Math.abs(Date.parse(a + 'T00:00:00Z') - Date.parse(b + 'T00:00:00Z')) / DAY;
const scored = (r: TwinRow) => Math.abs(Number(r.net_score) || 0) > 0.001;

/** True when two rows (already known to share bank, speaker and title) are one speech. */
export function sameSpeech(a: TwinRow, b: TwinRow): boolean {
  if (a.item_date === b.item_date) return true;
  if (days(a.item_date, b.item_date) > TWIN_DAYS) return false;
  const wa = Number(a.word_count) || 0, wb = Number(b.word_count) || 0;
  return wa > 0 && wb > 0 && Math.abs(wa - wb) / Math.max(wa, wb) <= TWIN_WORDS;
}

/** The row to keep of two copies of one speech. */
export function preferTwin(a: TwinRow, b: TwinRow): TwinRow {
  if (scored(a) !== scored(b)) return scored(a) ? a : b;
  if (a.item_date !== b.item_date) return a.item_date < b.item_date ? a : b;
  const ta = documentTier(a.source || '', a.title || ''), tb = documentTier(b.source || '', b.title || '');
  if (ta !== tb) return ta < tb ? a : b;
  const wa = Number(a.word_count) || 0, wb = Number(b.word_count) || 0;
  if (wa !== wb) return wa > wb ? a : b;
  return a.id < b.id ? a : b;
}

/** Ids of the rows to drop: every copy of a speech but the one preferTwin keeps. */
export function speechTwins(rows: TwinRow[]): string[] {
  const groups = new Map<string, TwinRow[]>();
  for (const r of rows) {
    const p = speechParts(r.title || '');
    if (!p) continue;
    const k = `${r.bank}|${p.who}|${p.body}`;
    const g = groups.get(k);
    if (g) g.push(r); else groups.set(k, [r]);
  }
  const drop: string[] = [];
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    g.sort((a, b) => a.item_date.localeCompare(b.item_date) || a.id.localeCompare(b.id));
    const kept: TwinRow[] = [];
    for (const r of g) {
      const k = kept.findIndex(x => sameSpeech(x, r));
      if (k < 0) { kept.push(r); continue; }
      const win = preferTwin(kept[k], r);
      drop.push(win.id === r.id ? kept[k].id : r.id);
      kept[k] = win;
    }
  }
  return drop;
}
