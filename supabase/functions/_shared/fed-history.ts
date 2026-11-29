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
export const fomcHistoricalUrl = (year: number) => `${FED}/monetarypolicy/fomchistorical${year}.htm`;
export const FOMC_CALENDARS_URL = `${FED}/monetarypolicy/fomccalendars.htm`;

export type FedKind = 'speech' | 'statement' | 'minutes' | 'presser';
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

/** FOMC decision dates (YYYYMMDD) linked from a historical-year or calendars page. */
export function fomcDatesFrom(html: string): string[] {
  return [...new Set([...html.matchAll(/monetary(\d{8})a\.htm/g)].map(m => m[1]))].sort();
}

/** The documents the live scrapers read for one FOMC meeting, with their live titles and sources. */
export function fomcMeetingDocs(d8: string): FedEntry[] {
  const date = iso(d8), md = mdY(d8);
  return [
    { kind: 'statement', date, title: `FOMC Statement — ${md}`, source: 'FOMC Statement', url: `${FED}/newsevents/pressreleases/monetary${d8}a.htm` },
    { kind: 'minutes', date, title: `FOMC Minutes — ${md}`, source: 'FOMC Minutes', url: `${FED}/monetarypolicy/fomcminutes${d8}.htm` },
    { kind: 'presser', date, title: `FOMC Press Conference Transcript — ${md}`, source: 'FOMC Press Conf',
      url: `${FED}/mediacenter/files/FOMCpresconf${d8}.pdf`, altUrl: `${FED}/monetarypolicy/fomcpressconf${d8}.htm` },
  ];
}

/**
 * Whether a page read at a statement URL is an FOMC policy statement: it records the vote. Other
 * "monetary…a" releases linked from the same pages (facilities, the 2020 longer-run goals) are not,
 * and would otherwise be read as a rate decision (a hold).
 */
export const isFomcStatementText = (text: string) =>
  /voting (?:\(by notation\) )?for (?:the|this) (?:fomc )?(?:monetary )?(?:policy )?action/i.test(text);
