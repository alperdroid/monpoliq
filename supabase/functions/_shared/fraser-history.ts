// ─────────────────────────────────────────────────────────────────────────────
// Regional Reserve Bank presidents' speeches before the live feeds, from FRASER (the St. Louis Fed's archive:
// "Statements and Speeches of <president>"). Each item has a date and a plain-text copy (with the PDF as a
// second place to read it).
//
// Only rate-setters count: a president's speech is kept only while in office (since/until) and in a year their
// bank votes on the FOMC (fomcVoterBanks). New York votes every year and comes from the BIS archive
// (bis-history.ts), so it is not taken here. Collections not found without FRASER's API (Dec 2026): Bullard
// (St. Louis), Kashkari (Minneapolis), Schmid (Kansas City).
//
// FRASER lists a collection's items in its page script (browseByData) and each item's date and text URL in a
// small metadata record; reading them all takes ~1,000 requests, too many for one edge-function call. So the
// index of kept items is built offline by scripts/build-fraser-index.ts into fraser_index.json, and the backfill
// (sentiment-analysis mode 'backfill-fraser-history') reads the texts listed there.
// ─────────────────────────────────────────────────────────────────────────────

import { isFomcVoter } from './fed-speeches.ts';

export const FRASER = 'https://fraser.stlouisfed.org';
export const FRASER_SOURCE = 'Member Speech (FRASER)';
export const FRASER_FIRST_YEAR = 2017;

export interface FraserCollection {
  /** As titles name the speaker ("Name: Title"); matched by the roster's patterns. */
  president: string;
  /** Reserve Bank city, as in fomcVoterBanks(). */
  bank: string;
  /** FRASER collection path. */
  title: string;
  /** In office from (inclusive) and until (exclusive). */
  since: string;
  until?: string;
}

// Presidents who served from 2017 on, except New York (BIS). Terms checked Dec 2026.
export const FRASER_COLLECTIONS: FraserCollection[] = [
  { president: 'Eric S. Rosengren', bank: 'Boston', title: '/title/statements-speeches-eric-rosengren-9015', since: '2007-07-23', until: '2021-10-01' },
  { president: 'Susan M. Collins', bank: 'Boston', title: '/title/statements-speeches-susan-m-collins-9016', since: '2022-07-01' },
  { president: 'Patrick T. Harker', bank: 'Philadelphia', title: '/title/statements-speeches-patrick-t-harker-6102', since: '2015-07-01', until: '2025-07-01' },
  { president: 'Anna L. Paulson', bank: 'Philadelphia', title: '/title/statements-speeches-anna-l-paulson-9813', since: '2025-07-01' },
  { president: 'Loretta J. Mester', bank: 'Cleveland', title: '/title/statements-speeches-loretta-j-mester-9033', since: '2014-06-01', until: '2024-07-01' },
  { president: 'Beth M. Hammack', bank: 'Cleveland', title: '/title/statements-speeches-beth-m-hammack-9815', since: '2024-08-21' },
  { president: 'Jeffrey M. Lacker', bank: 'Richmond', title: '/title/statements-speeches-jeffrey-m-lacker-6827', since: '2004-08-01', until: '2017-04-05' },
  { president: 'Thomas I. Barkin', bank: 'Richmond', title: '/title/statements-speeches-tom-barkin-9266', since: '2018-01-01' },
  { president: 'Dennis P. Lockhart', bank: 'Atlanta', title: '/title/statements-speeches-dennis-lockhart-5579', since: '2007-03-01', until: '2017-03-01' },
  { president: 'Raphael W. Bostic', bank: 'Atlanta', title: '/title/statements-speeches-raphael-bostic-8996', since: '2017-06-05', until: '2026-03-01' },
  { president: 'Charles L. Evans', bank: 'Chicago', title: '/title/statements-speeches-charles-l-evans-8969', since: '2007-09-01', until: '2023-01-09' },
  { president: 'Austan D. Goolsbee', bank: 'Chicago', title: '/title/statements-speeches-austan-d-goolsbee-8963', since: '2023-01-09' },
  { president: 'Alberto G. Musalem', bank: 'St. Louis', title: '/title/statements-speeches-alberto-g-musalem-7081', since: '2024-04-02' },
  { president: 'Esther L. George', bank: 'Kansas City', title: '/title/statements-speeches-esther-l-george-9278', since: '2011-10-01', until: '2023-02-01' },
  { president: 'Robert S. Kaplan', bank: 'Dallas', title: '/title/statements-speeches-robert-s-kaplan-6146', since: '2015-09-08', until: '2021-10-09' },
  { president: 'Lorie K. Logan', bank: 'Dallas', title: '/title/statements-speeches-lorie-k-logan-7058', since: '2022-08-22' },
  { president: 'John C. Williams', bank: 'San Francisco', title: '/title/statements-speeches-john-c-williams-9040', since: '2011-03-01', until: '2018-06-18' },
  { president: 'Mary C. Daly', bank: 'San Francisco', title: '/title/statements-speeches-mary-c-daly-9034', since: '2018-10-01' },
];

/** Whether a speech by this president on `date` counts: in office, and their bank votes that year. */
export const countsOn = (c: Pick<FraserCollection, 'bank' | 'since' | 'until'>, date: string) =>
  date >= c.since && (!c.until || date < c.until) && isFomcVoter(c.bank, date);

export interface FraserListed { id: string; name: string; url: string; decade: string }

/** A collection page's items, from the browseByData object its script carries. */
export function parseBrowseData(html: string): FraserListed[] {
  const m = html.match(/var browseByData = (\{[\s\S]*?\});\s*\n/);
  if (!m) return [];
  let data: Record<string, { items?: { id: string; name?: string; sort_title?: string; url: string; decade?: string }[] }>;
  try { data = JSON.parse(m[1]); } catch { return []; }
  return Object.values(data).flatMap(d => (d.items ?? []).map(it => ({
    id: String(it.id), name: String(it.name ?? it.sort_title ?? ''), url: it.url, decade: String(it.decade ?? ''),
  })));
}

export interface FraserItem {
  president: string; bank: string; date: string; title: string; item: string; text_url: string | null; pdf_url: string | null;
}

/**
 * An item's metadata record (metadata.php?type=item&id=…&json=1): date, title and where its text is. Only documents:
 * some items are videos of an event (Kaplan, 2017: an .mp4 of 60–160MB in the "PDF" field, no text), and reading one
 * took the edge function past its memory allowance.
 */
export function itemFromMetadata(meta: Record<string, any>, c: FraserCollection): FraserItem | null {
  const date = String(meta?.originInfo?.sortDate ?? '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const media: string[] = [meta?.physicalDescription?.internetMediaType ?? []].flat().map(String);
  const pdf = String(meta?.location?.pdfUrl?.[0] ?? '');
  if ((media.length && !media.includes('application/pdf')) || (pdf && !/\.pdf$/i.test(pdf))) return null;
  const title = String(meta?.titleInfo?.[0]?.title ?? '').replace(/\s+/g, ' ').trim();
  const id = String(meta?.recordInfo?.recordIdentifier?.[0] ?? '');
  if (!title || !id) return null;
  return {
    president: c.president, bank: c.bank, date, title, item: id,
    text_url: meta?.location?.textUrl?.[0] ?? null, pdf_url: pdf || null,
  };
}

/** "Loretta J. Mester: Acknowledging Uncertainty", the "Name: Title" form the roster and calibration read. */
export const fraserTitle = (it: Pick<FraserItem, 'president' | 'title'>) => `${it.president}: ${it.title}`;

/** The index entries of one year that count (in office, voting year). */
export function fraserEntries(index: FraserItem[], year: number): FraserItem[] {
  const byName = new Map(FRASER_COLLECTIONS.map(c => [c.president, c]));
  return index
    .filter(it => +it.date.slice(0, 4) === year && (it.text_url || it.pdf_url) && (!it.pdf_url || /\.pdf$/i.test(it.pdf_url)))
    .filter(it => { const c = byName.get(it.president); return !!c && countsOn(c, it.date); })
    .sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
}
