// ─────────────────────────────────────────────────────────────────────────────
// Fed communications history from federalreserve.gov, for backfilling the years before the live
// feeds: Board members' speeches (yearly pages /newsevents/<year>-speeches.htm) and, for each FOMC
// meeting (fomchistorical<year>.htm to 2020, fomccalendars.htm from 2021), the statement, minutes and
// press-conference transcript at the same URLs the live scrapers read. Titles and sources follow the
// live scrape so backfilled items line up with (and dedupe against) stored ones.
// Pure parsing here; fetching and scoring live in sentiment-analysis (mode 'backfill-fed-history').
// Regional presidents are not included (their banks' sites differ; BIS covers recent years).
// ─────────────────────────────────────────────────────────────────────────────

import { decodeHtml } from './ecb-history.ts';

export const FED_HISTORY_FIRST_YEAR = 2017;
const FED = 'https://www.federalreserve.gov';

export const fedSpeechesUrl = (year: number) => `${FED}/newsevents/${year}-speeches.htm`;
export const fedTestimonyUrl = (year: number) => `${FED}/newsevents/${year}-testimony.htm`;
export const fomcHistoricalUrl = (year: number) => `${FED}/monetarypolicy/fomchistorical${year}.htm`;
export const FOMC_CALENDARS_URL = `${FED}/monetarypolicy/fomccalendars.htm`;

export type FedKind = 'speech' | 'testimony' | 'statement' | 'minutes' | 'presser';
export interface FedEntry {
  kind: FedKind; date: string; title: string; source: string; url: string;
  /** Second place to read the text when the first is missing or unreadable (press conference HTML page). */
  altUrl?: string;
}

const iso = (d8: string) => `${d8.slice(0, 4)}-${d8.slice(4, 6)}-${d8.slice(6, 8)}`;
const mdY = (d8: string) => `${d8.slice(4, 6)}/${d8.slice(6, 8)}/${d8.slice(0, 4)}`;

/**
 * Board speeches listed on a year page, as the live RSS titles them ("Surname, Title"), oldest first.
 * The date is the one in the speech's URL (bowman20261125a.htm), falling back to the listed date.
 */
export function parseFedSpeechPage(html: string): FedEntry[] {
  const out: FedEntry[] = [];
  const seen = new Set<string>();
  // one block per event: <time>MM/DD/YYYY</time> … <a href="/newsevents/speech/…"><em>Title</em></a> … news__speaker
  for (const block of html.split(/<time>/).slice(1)) {
    const t = block.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})<\/time>/);
    const a = block.match(/<a href="(\/newsevents\/speech\/([a-z]+)(\d{8})[a-z]?\.htm)"[^>]*>([\s\S]*?)<\/a>/);
    if (!a) continue;
    const url = FED + a[1];
    if (seen.has(url)) continue;
    seen.add(url);
    const speaker = decodeHtml(block.match(/<p class="news__speaker">([\s\S]*?)<\/p>/)?.[1] ?? '');
    const surname = speaker.split(' ').filter(w => !/^(jr\.?|sr\.?|iii|ii)$/i.test(w)).pop()
      || a[2].charAt(0).toUpperCase() + a[2].slice(1);
    const title = decodeHtml(a[4]);
    if (!title) continue;
    const date = /^\d{8}$/.test(a[3]) ? iso(a[3]) : t ? `${t[3]}-${t[1].padStart(2, "0")}-${t[2].padStart(2, "0")}` : "";
    if (!date) continue;
    out.push({ kind: 'speech', date, title: `${surname}, ${title}`, source: 'Fed Speech', url });
  }
  return out.sort((x, y) => x.date.localeCompare(y.date) || x.url.localeCompare(y.url));
}

const BOARD_ROLE = /^(?:Chair(?:man)?(?:\s+Pro\s+Tempore)?|Vice\s+Chair(?:man)?(?:\s+for\s+Supervision)?|Governor)\s+/;
export const FED_TESTIMONY_FEED = `${FED}/feeds/testimony.xml`;

/**
 * Board members' congressional testimony on a year page (the Chair's semiannual testimony among it), as
 * "Name: Title" (source 'Fed Testimony'). Staff testimony is left out: only the Chair, Vice Chairs and Governors.
 */
export function parseFedTestimonyPage(html: string): FedEntry[] {
  const out: FedEntry[] = [];
  const seen = new Set<string>();
  for (const block of html.split(/<time>/).slice(1)) {
    const t = block.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})<\/time>/);
    const a = block.match(/<a href="(\/newsevents\/testimony\/[a-z]+(\d{8})[a-z]?\.htm)"[^>]*>([\s\S]*?)<\/a>/);
    if (!a) continue;
    const url = FED + a[1];
    if (seen.has(url)) continue;
    const speaker = decodeHtml(block.match(/<p class="news__speaker">([\s\S]*?)<\/p>/)?.[1] ?? '');
    if (!BOARD_ROLE.test(speaker)) continue;
    seen.add(url);
    const name = speaker.replace(BOARD_ROLE, '').trim();
    const title = decodeHtml(a[3]);
    const date = /^\d{8}$/.test(a[2]) ? iso(a[2]) : t ? `${t[3]}-${t[1].padStart(2, '0')}-${t[2].padStart(2, '0')}` : '';
    if (!title || !name || !date) continue;
    out.push({ kind: 'testimony', date, title: `${name}: ${title}`, source: 'Fed Testimony', url });
  }
  return out.sort((x, y) => x.date.localeCompare(y.date) || x.url.localeCompare(y.url));
}

/**
 * The current year has no year page yet: its testimony comes from the feed ("Surname, Title"), staff included,
 * so each candidate is kept only if its page names a Board member (testimonySpeaker).
 */
export function parseFedTestimonyFeed(xml: string): { date: string; title: string; url: string }[] {
  const out: { date: string; title: string; url: string }[] = [];
  for (const it of xml.match(/<item>[\s\S]*?<\/item>/g) ?? []) {
    const cdata = (s: string) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').trim();
    const link = cdata(it.match(/<link>([\s\S]*?)<\/link>/)?.[1] ?? '');
    const m = link.match(/\/newsevents\/testimony\/[a-z]+(\d{8})[a-z]?\.htm$/);
    if (!m) continue;
    const raw = decodeHtml(cdata(it.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? ''));
    const title = raw.includes(', ') ? raw.slice(raw.indexOf(', ') + 2) : raw;
    out.push({ date: iso(m[1]), title, url: link.startsWith('http') ? link : FED + link });
  }
  return out;
}

/** "Kevin Warsh" when a testimony page's speaker line links to a Board member's biography; else null (staff). */
export function testimonySpeaker(html: string): string | null {
  const block = html.match(/<p class="speaker">([\s\S]*?)<\/p>/)?.[1] ?? '';
  const a = block.match(/<a href="\/aboutthefed\/bios\/board\/[^"]+"[^>]*>([\s\S]*?)<\/a>/);
  if (!a) return null;
  const name = decodeHtml(a[1]).replace(BOARD_ROLE, '').trim();
  return name || null;
}

/** FOMC decision dates (YYYYMMDD) linked from a historical-year or calendars page. */
export function fomcDatesFrom(html: string): string[] {
  return [...new Set([...html.matchAll(/monetary(\d{8})a\.htm/g)].map(m => m[1]))].sort();
}

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const shiftDays = (isoDate: string, n: number) => new Date(new Date(isoDate + 'T00:00:00Z').getTime() + n * 86400000).toISOString().slice(0, 10);
const daysFrom = (a: string, b: string) => Math.round((new Date(b + 'T00:00:00Z').getTime() - new Date(a + 'T00:00:00Z').getTime()) / 86400000);

/**
 * Minutes release dates by meeting (YYYYMMDD → YYYY-MM-DD), as the calendar pages state them: after the
 * link on fomccalendars.htm ("HTML (Released February 18, 2026)"), before it on the historical pages
 * ("Minutes (Released February 20, 2019):"). The nearest statement within 400 characters that falls
 * 7–45 days after the meeting, so a neighbouring meeting's date is never taken.
 */
export function minutesReleaseDates(html: string): Record<string, string> {
  const stated = [...html.matchAll(/Released\s+([A-Za-z]+)\s+(\d{1,2}),\s+(\d{4})/g)].flatMap(m => {
    const mo = MONTHS.indexOf(m[1].toLowerCase());
    return mo < 0 ? [] : [{ pos: m.index ?? 0, date: `${m[3]}-${String(mo + 1).padStart(2, '0')}-${m[2].padStart(2, '0')}` }];
  });
  const out: Record<string, string> = {};
  for (const link of html.matchAll(/fomcminutes(\d{8})\.htm/g)) {
    const d8 = link[1];
    if (out[d8]) continue;
    const meeting = iso(d8);
    let best: string | null = null, bestDist = Infinity;
    for (const r of stated) {
      const dist = Math.abs(r.pos - (link.index ?? 0)), lag = daysFrom(meeting, r.date);
      if (dist <= 400 && lag >= 7 && lag <= 45 && dist < bestDist) { best = r.date; bestDist = dist; }
    }
    if (best) out[d8] = best;
  }
  return out;
}

/** The Fed releases minutes three weeks after the decision: the date when no page states it. */
export const minutesReleaseFallback = (d8: string) => shiftDays(iso(d8), 21);

/**
 * The documents the live scrapers read for one FOMC meeting, with their live titles and sources. The
 * minutes are dated when they were released (weeks after the meeting), the title keeps the meeting date.
 */
export function fomcMeetingDocs(d8: string, minutesReleased?: string | null): FedEntry[] {
  const date = iso(d8), md = mdY(d8);
  return [
    { kind: 'statement', date, title: `FOMC Statement — ${md}`, source: 'FOMC Statement', url: `${FED}/newsevents/pressreleases/monetary${d8}a.htm` },
    { kind: 'minutes', date: minutesReleased || minutesReleaseFallback(d8), title: `FOMC Minutes — ${md}`, source: 'FOMC Minutes', url: `${FED}/monetarypolicy/fomcminutes${d8}.htm` },
    { kind: 'presser', date, title: `FOMC Press Conference Transcript — ${md}`, source: 'FOMC Press Conf',
      url: `${FED}/mediacenter/files/FOMCpresconf${d8}.pdf`, altUrl: `${FED}/monetarypolicy/fomcpressconf${d8}.htm` },
  ];
}

/** The meeting (YYYY-MM-DD) a minutes row belongs to, from its URL or its title; null if neither says. */
export function minutesMeetingDate(row: { url?: string | null; title?: string | null }): string | null {
  const u = row.url?.match(/fomcminutes(\d{8})/);
  if (u) return iso(u[1]);
  const t = row.title?.match(/(\d{2})\/(\d{2})\/(\d{4})/);
  return t ? `${t[3]}-${t[1]}-${t[2]}` : null;
}

/**
 * Whether a page read at a statement URL is an FOMC policy statement: it records the vote. Other
 * "monetary…a" releases linked from the same pages (facilities, the 2020 longer-run goals) are not,
 * and would otherwise be read as a rate decision (a hold).
 */
export const isFomcStatementText = (text: string) =>
  /voting (?:\(by notation\) )?for (?:the|this) (?:fomc )?(?:monetary )?(?:policy )?action/i.test(text);
