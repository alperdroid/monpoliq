// ─────────────────────────────────────────────────────────────────────────────
// ECB communications history from the ECB's own yearly index pages
// (www.ecb.europa.eu/<section>/<year>/html/index_include.en.html), for backfilling the years
// before the live feeds started. Titles, sources and dates follow the live scrape, so backfilled
// items line up with (and dedupe against) the ones the RSS feeds and include-file scrapers wrote.
// Pure parsing here; fetching and scoring live in sentiment-analysis (mode 'backfill-ecb-history').
// ─────────────────────────────────────────────────────────────────────────────

// The blog is left out: its posts are mostly by staff economists, not rate-setters.
export type EcbKind = 'speeches' | 'interviews' | 'decisions' | 'statements' | 'accounts';

interface KindSpec {
  path: string;
  /** Source label the live scrape uses for these items. */
  source: string;
  /** Document id in the link (ecb.sp211210~hash.en.html). */
  id: RegExp;
}

export const ECB_KINDS: Record<EcbKind, KindSpec> = {
  // Executive Board speeches and interviews: Governing Council members by definition
  // ids: "ecb.sp191212…" since spring 2017, plain "sp170119.en.html" before (the parser missed those until Dec 2026: no
  // ECB press conference stored for Jan or Mar 2017)
  speeches: { path: 'press/key/date', source: 'ECB Press', id: /(?:\/|ecb\.)sp\d{6}/ },
  interviews: { path: 'press/inter/date', source: 'ECB Press', id: /(?:\/|ecb\.)in\d{6}/ },
  // "Monetary policy decisions" press releases: decision documents (decision-v1.0 path)
  decisions: { path: 'press/govcdec/mopo', source: 'ECB Press', id: /(?:\/|ecb\.)mp\d{6}/ },
  statements: { path: 'press/press_conference/monetary-policy-statement', source: 'ECB Press Conf', id: /(?:\/|ecb\.)is\d{6}/ },
  accounts: { path: 'press/accounts', source: 'ECB Monetary Policy Accounts', id: /(?:\/|ecb\.)mg\d{6}/ },
};

export const ECB_KIND_LIST = Object.keys(ECB_KINDS) as EcbKind[];

/**
 * Decisions the yearly decisions page does not list: it starts in April 2017; the January and March 2017 releases are
 * press releases of the older form (pr170119.en.html, titled "Monetary policy decisions"; checked Dec 2026).
 */
export const ECB_UNLISTED_DECISIONS: EcbEntry[] = [
  { kind: 'decisions', date: '2017-01-19', url: 'https://www.ecb.europa.eu/press/pr/date/2017/html/pr170119.en.html', title: 'Monetary policy decisions', source: 'ECB Press' },
  { kind: 'decisions', date: '2017-03-09', url: 'https://www.ecb.europa.eu/press/pr/date/2017/html/pr170309.en.html', title: 'Monetary policy decisions', source: 'ECB Press' },
];
/** Earliest year whose index pages use the current markup. */
export const ECB_HISTORY_FIRST_YEAR = 2017;

export const ecbIndexUrl = (kind: EcbKind, year: number) =>
  `https://www.ecb.europa.eu/${ECB_KINDS[kind].path}/${year}/html/index_include.en.html`;

export interface EcbEntry { kind: EcbKind; date: string; url: string; title: string; source: string }

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', hellip: '…' };

export function decodeHtml(s: string): string {
  return s
    .replace(/<[^>]+>/g, '')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m)
    .replace(/\s+/g, ' ')
    .trim();
}

/** Title and source key the live scrape would have written (normalised for comparison). */
export function titleKey(title: string): string {
  return decodeHtml(title).toLowerCase().replace(/[’‘]/g, "'").replace(/[^\p{L}\p{N}' ]+/gu, ' ').replace(/\s+/g, ' ').trim();
}

const mdY = (iso: string) => `${iso.slice(5, 7)}/${iso.slice(8, 10)}/${iso.slice(0, 4)}`;
/** Date in the document id (ecb.is191212 → 2019-12-12), as the live include-file scrapers use. */
const idDate = (url: string, id: RegExp) => {
  const m = url.match(new RegExp(id.source.replace('\\d{6}', '(\\d{2})(\\d{2})(\\d{2})')));
  return m ? `20${m[1]}-${m[2]}-${m[3]}` : null;
};

/** Every English document of `kind` listed on one year's index page, oldest first. */
export function parseEcbIndex(html: string, kind: EcbKind): EcbEntry[] {
  const spec = ECB_KINDS[kind];
  const out: EcbEntry[] = [];
  const seen = new Set<string>();
  for (const chunk of html.split('<dt isoDate="').slice(1)) {
    const date = chunk.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const m = chunk.match(/<div class="title">\s*<a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/);
    if (!m) continue;
    let url = m[1].split('?')[0];
    if (!spec.id.test(url) || /annex/i.test(url) || !/\.en\.(html|pdf)$/.test(url)) continue;
    if (!url.startsWith('http')) url = 'https://www.ecb.europa.eu' + url;
    if (seen.has(url)) continue;
    seen.add(url);
    let title = decodeHtml(m[2]);
    let d = date;
    // Live naming for the press conference and account scrapers (date from the document id)
    if (kind === 'statements' || kind === 'accounts') {
      d = idDate(url, spec.id) ?? date;
      title = kind === 'statements' ? `ECB Monetary Policy Press Conference — ${mdY(d)}` : `ECB Monetary Policy Account — ${mdY(d)}`;
    }
    if (!title) continue;
    out.push({ kind, date: d, url, title, source: spec.source });
  }
  // one press conference / account per date, as the live scrapers keep
  const byDate = new Set<string>();
  return out
    .filter(e => (e.kind === 'statements' || e.kind === 'accounts') ? (byDate.has(e.kind + e.date) ? false : (byDate.add(e.kind + e.date), true)) : true)
    .sort((a, b) => a.date.localeCompare(b.date) || a.url.localeCompare(b.url));
}

// ── Who counts: Executive Board members on the date (all Governing Council members) ──
// Mirrors the ecb-board entries of src/data/committee-roster.ts (checked by a test there).
// The ECB's speech lists also carry the Supervisory Board chair, who is not a rate-setter.
export interface BoardTerm { name: string; patterns: string[]; since: string; until?: string }

export const ECB_EXECUTIVE_BOARD: BoardTerm[] = [
  { name: 'Vítor Constâncio', patterns: ['constâncio', 'constancio'], since: '2010-06-01', until: '2018-06-01' },
  { name: 'Peter Praet', patterns: ['praet'], since: '2011-06-01', until: '2019-06-01' },
  { name: 'Mario Draghi', patterns: ['draghi'], since: '2011-11-01', until: '2019-11-01' },
  { name: 'Benoît Cœuré', patterns: ['cœuré', 'coeuré', 'coeure'], since: '2012-01-01', until: '2020-01-01' },
  { name: 'Yves Mersch', patterns: ['mersch'], since: '2012-12-15', until: '2020-12-15' },
  { name: 'Sabine Lautenschläger', patterns: ['lautenschläger', 'lautenschlaeger'], since: '2014-01-27', until: '2019-11-01' },
  { name: 'Luis de Guindos', patterns: ['guindos'], since: '2018-06-01', until: '2026-06-01' },
  { name: 'Philip Lane', patterns: ['lane'], since: '2019-06-01' },
  { name: 'Christine Lagarde', patterns: ['lagarde'], since: '2019-11-01', until: '2027-02-07' },
  { name: 'Isabel Schnabel', patterns: ['schnabel'], since: '2020-01-01', until: '2027-01-03' },
  { name: 'Fabio Panetta', patterns: ['panetta'], since: '2020-01-01', until: '2023-11-01' },
  { name: 'Frank Elderson', patterns: ['elderson'], since: '2020-12-15' },
  { name: 'Piero Cipollone', patterns: ['cipollone'], since: '2023-11-01' },
  { name: 'Boris Vujčić', patterns: ['vujčić', 'vujcic'], since: '2026-06-01' },
];

const words = (s: string) => decodeHtml(s).toLowerCase().split(/[^\p{L}]+/u).filter(Boolean);

/** The Executive Board member named in `who` (speaker field or the "Name:" part of a title) serving on `date`. */
export function boardMemberOn(who: string, date: string): string | null {
  const w = new Set(words(who));
  const m = ECB_EXECUTIVE_BOARD.find(b => b.since <= date && (!b.until || date < b.until) && b.patterns.some(p => w.has(p)));
  return m?.name ?? null;
}

/** "Speaker: Title" → the speaker part (empty when the title has no speaker prefix). */
export const titleSpeaker = (title: string) => (title.includes(':') ? title.slice(0, title.indexOf(':')) : '');

// ── The ECB's own dataset of every speech with its text (pipe-separated, newest first, one row per line) ──
export const ECB_SPEECHES_CSV = 'https://www.ecb.europa.eu/press/key/shared/data/all_ECB_speeches.csv';
/**
 * Index pages for Executive Board speeches and interviews stop after this year (in fact mid-2024: speeches in
 * August, interviews in March). The CSV supplies later speeches and fills gaps in every year (see below).
 */
export const ECB_SPEECH_INDEX_LAST_YEAR = 2024;

const EN_FUNCTION_WORDS = new Set(['the', 'of', 'and', 'to', 'is', 'that', 'for', 'with', 'as', 'are', 'this', 'by', 'we', 'it', 'has', 'have', 'which', 'from', 'our', 'will', 'not', 'be', 'been', 'their', 'would', 'these', 'more', 'than']);

/** English prose: common English function words make up a clear share of the words (the frozen scorer is English-only). */
export function isEnglishText(text: string): boolean {
  const w = text.slice(0, 4000).toLowerCase().match(/\p{L}+/gu) ?? [];
  if (w.length < 50) return false;
  return w.filter(x => EN_FUNCTION_WORDS.has(x)).length / w.length >= 0.12;
}

export interface CsvSpeech { date: string; speakers: string; title: string; subtitle: string; contents: string }

export function parseSpeechCsvLine(line: string): CsvSpeech | null {
  const f = line.split('|');
  if (f.length < 5 || !/^\d{4}-\d{2}-\d{2}$/.test(f[0])) return null;
  return { date: f[0], speakers: f[1].trim(), title: decodeHtml(f[2]), subtitle: decodeHtml(f[3]), contents: f.slice(4).join('|').trim() };
}

/** The title the live RSS gives a speech: "Speaker[, Speaker]: Title". */
export function speechTitle(s: Pick<CsvSpeech, 'speakers' | 'title'>): string {
  const who = s.speakers.split(',').map(x => x.trim()).filter(Boolean).join(', ');
  return who ? `${who}: ${s.title}` : s.title;
}

/** Speeches of one year from the CSV stream; stops reading once past the year (rows are newest first). */
export async function speechesOfYear(body: ReadableStream<Uint8Array>, year: number): Promise<CsvSpeech[]> {
  const out: CsvSpeech[] = [];
  const reader = body.pipeThrough(new TextDecoderStream() as unknown as ReadableWritablePair<string, Uint8Array>).getReader();
  let buf = '', header = true, done = false;
  const take = (line: string) => {
    if (header) { header = false; return; }
    const s = parseSpeechCsvLine(line.replace(/\r$/, ''));
    if (!s) return;
    const y = +s.date.slice(0, 4);
    if (y === year) out.push(s);
    else if (y < year) done = true;
  };
  while (!done) {
    const { value, done: end } = await reader.read();
    if (end) { if (buf) take(buf); break; }
    buf += value;
    let i: number;
    while (!done && (i = buf.indexOf('\n')) >= 0) { take(buf.slice(0, i)); buf = buf.slice(i + 1); }
  }
  await reader.cancel().catch(() => {});
  return out;
}
