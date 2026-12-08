// ─────────────────────────────────────────────────────────────────────────────
// Rate-setters' speeches before the live feeds, from the BIS central bankers' speeches archive:
// one zip per year (https://www.bis.org/speeches/central-bank/download), a CSV with each speech's
// BIS page URL, title ("Speaker: Title"), description (the speaker's role on the day), delivery date,
// full English text and author.
//
// Who is taken is decided as in the live BIS path (member-sources.ts classifyMember, by the role in the
// description): euro-area national central bank governors (ECB) and Reserve Bank presidents (FED). The
// ECB Executive Board and the Fed Board come from their own sites (ecb-history.ts, fed-history.ts).
// Only rate-setters on the date: a governor once the country is in the euro area (Croatia 2023, Bulgaria
// 2026), a Reserve Bank president in a year the bank votes (fomcVoterBanks). In practice the archive
// carries the New York Fed president (who votes every year) and almost no other Reserve Bank president.
// ─────────────────────────────────────────────────────────────────────────────

import { classifyMember, deliveredDate, nonVotingActing, type BisItem, type MemberSpeech } from './member-sources.ts';
import { isFomcVoter } from './fed-speeches.ts';
import { isEnglishText } from './ecb-history.ts';

export const BIS_HISTORY_FIRST_YEAR = 2017;
export const BIS_HISTORY_SOURCE = 'Member Speech (BIS)';
export const bisArchiveUrl = (year: number) =>
  `https://www.bis.org/pages/download-central-bankers-speeches/speeches-${year}.zip`;

/** Euro-area entry of the NCBs that joined after 2016 (their governors sit on the Governing Council from then). */
export const EURO_AREA_ENTRY: Record<string, string> = {
  'Croatian National Bank': '2023-01-01',
  'Bulgarian National Bank': '2026-01-01',
};

/** Where the first file of a zip archive sits (read through its central directory): its bytes and method. */
export function zipFirstEntry(zip: Uint8Array): { data: Uint8Array; method: number } {
  const dv = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  let eocd = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('not a zip archive');
  const cd = dv.getUint32(eocd + 16, true);
  if (dv.getUint32(cd, true) !== 0x02014b50) throw new Error('zip central directory not found');
  const method = dv.getUint16(cd + 10, true);
  const size = dv.getUint32(cd + 20, true);
  const local = dv.getUint32(cd + 42, true);
  if (dv.getUint32(local, true) !== 0x04034b50) throw new Error('zip local header not found');
  const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
  if (method !== 0 && method !== 8) throw new Error(`zip method ${method} not supported`);
  return { data: zip.subarray(start, start + size), method };
}

/** The first file of a zip archive as a stream of text, inflated as it is read (no whole copy in memory). */
export function unzipFirstText(zip: Uint8Array): ReadableStream<string> {
  const { data, method } = zipFirstEntry(zip);
  const bytes = new Blob([new Uint8Array(data)]).stream();
  const raw = method === 8 ? bytes.pipeThrough(new DecompressionStream('deflate-raw')) : bytes;
  return raw.pipeThrough(new TextDecoderStream() as unknown as ReadableWritablePair<string, Uint8Array>);
}

/** The first file of a zip archive, whole (the index builder and tests). */
export async function unzipFirst(zip: Uint8Array): Promise<Uint8Array> {
  const { data, method } = zipFirstEntry(zip);
  if (method === 0) return data;
  const stream = new Blob([new Uint8Array(data)]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/**
 * RFC 4180 CSV, read chunk by chunk: quoted fields may hold commas, doubled quotes and line breaks. It jumps
 * between quotes and separators with native string search (a character loop over a year's 20MB archive cost
 * more than an edge function's CPU and memory allowance), and hands over each row as it completes.
 */
export class CsvStream {
  private row: string[] = [];
  private parts: string[] = [];
  private quoted = false;
  private quoteAtEnd = false;   // a quote ended the last chunk inside a quoted field: escaped or closing?
  private skipLf = false;       // a row ended on \r: drop a \n that starts the next chunk
  constructor(private onRow: (row: string[]) => void) {}

  push(s: string): void {
    let i = 0;
    if (this.quoteAtEnd) {
      this.quoteAtEnd = false;
      if (s[0] === '"') { this.parts.push('"'); i = 1; } else this.quoted = false;
    }
    if (this.skipLf) { this.skipLf = false; if (s[i] === '\n') i++; }
    const sep = /[,\r\n"]/g;
    while (i < s.length) {
      if (this.quoted) {
        const j = s.indexOf('"', i);
        if (j < 0) { this.parts.push(s.slice(i)); return; }
        this.parts.push(s.slice(i, j));
        if (j + 1 >= s.length) { this.quoteAtEnd = true; return; }
        if (s[j + 1] === '"') { this.parts.push('"'); i = j + 2; } else { this.quoted = false; i = j + 1; }
        continue;
      }
      sep.lastIndex = i;
      const m = sep.exec(s);
      if (!m) { this.parts.push(s.slice(i)); return; }
      const k = m.index;
      if (k > i) this.parts.push(s.slice(i, k));
      const c = s[k];
      i = k + 1;
      if (c === '"') { this.quoted = true; continue; }
      this.endField();
      if (c === ',') continue;
      this.endRow();
      if (c === '\r') { if (i < s.length) { if (s[i] === '\n') i++; } else this.skipLf = true; }
    }
  }

  end(): void {
    if (this.parts.length || this.row.length) { this.endField(); this.endRow(); }
  }

  private endField() { this.row.push(this.parts.length === 1 ? this.parts[0] : this.parts.join('')); this.parts = []; }
  private endRow() {
    const r = this.row;
    this.row = [];
    if (r.length > 1 || r[0] !== '') this.onRow(r);
  }
}

/** A whole CSV text (tests, the index builder). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  const p = new CsvStream(r => rows.push(r));
  p.push(text);
  p.end();
  return rows;
}

export interface BisRow { url: string; title: string; description: string; date: string; text: string; author: string }

type Columns = Record<keyof BisRow, number>;
function columnsOf(head: string[]): Columns {
  const col = (n: string) => head.indexOf(n);
  const ix = { url: col('url'), title: col('title'), description: col('description'), date: col('date'), text: col('text'), author: col('author') };
  if (Object.values(ix).some(i => i < 0)) throw new Error('BIS archive: unexpected columns ' + head.join(','));
  return ix;
}
const rowOf = (r: string[], ix: Columns): BisRow => ({
  url: r[ix.url] ?? '', title: (r[ix.title] ?? '').trim(), description: (r[ix.description] ?? '').replace(/\s+/g, ' ').trim(),
  date: (r[ix.date] ?? '').slice(0, 10), text: r[ix.text] ?? '', author: (r[ix.author] ?? '').trim(),
});

/** The archive's rows by column name. */
export function bisRows(csv: string): BisRow[] {
  const [head, ...rest] = parseCsv(csv);
  if (!head) return [];
  const ix = columnsOf(head);
  return rest.map(r => rowOf(r, ix));
}

/** "Speaker: Title", as the live feed stores it (the archive leaves the speaker out of some titles). */
export function bisTitle(r: Pick<BisRow, 'title' | 'author'>): string {
  return r.title.includes(':') || !r.author ? r.title : `${r.author}: ${r.title}`;
}

/** Whether the speaker sat on the rate-setting committee on `date`. */
export function isRateSetterOn(m: Pick<MemberSpeech, 'bank' | 'institution'>, date: string): boolean {
  if (m.bank === 'FED') return isFomcVoter(m.institution, date);
  const entry = Object.entries(EURO_AREA_ENTRY).find(([ncb]) => ncb.toLowerCase() === m.institution.toLowerCase())?.[1];
  return !entry || date >= entry;
}

/**
 * The speaker's own role: the words after their name up to where the occasion starts (", at the …").
 * Read alone, so that "Vice-President of the Bundesbank, to mark the change in office of the President of
 * the Deutsche Bundesbank" is not taken for the President.
 */
export function rolePhrase(description: string, author: string): string {
  const surname = author.trim().split(/\s+/).pop() ?? '';
  const at = surname ? description.indexOf(surname) : -1;
  if (at < 0) return description;
  const rest = description.slice(at + surname.length);
  const end = rest.search(/,\s+(?:at|to|on|in|for|before|during|prepared|delivered|via|with|from|marking)\b/i);
  return rest.slice(0, end < 0 ? 200 : end);
}

/** Not a member when speaking: "former Governor", "Governor (at time of speaking Deputy Governor)". */
export const notMemberWhenSpeaking = (role: string) =>
  /\bformer\b/i.test(role) || /time\s+of\s+speaking[^)]*\b(?:Deputy|Vice)\b/i.test(role);

export interface BisHistoryEntry {
  date: string; title: string; url: string; text: string; speaker: string; institution: string; bank: 'FED' | 'ECB';
}
export interface BisSkip { date: string; title: string; status: string }

/** One bank's rate-setter speeches in a year of the archive, oldest first, with what was left out and why. */
/** One archive row: a rate-setter's speech to keep, a member's speech left out (and why), or nothing of ours. */
export function bisEntryOf(r: BisRow, bank: 'FED' | 'ECB', year: number): { entry: BisHistoryEntry } | { skip: BisSkip } | null {
  const role = rolePhrase(r.description, r.author);
  const item: BisItem = {
    title: r.title, speaker: r.author.replace(/^(Dr|Mr|Ms|Mrs|Prof)\.?\s+/i, ''), description: role,
    url: r.url, pdf: null, published: r.date, delivered: deliveredDate(r.description),
  };
  const m = classifyMember(item);
  if (!m || m.bank !== bank) return null;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(r.date) ? r.date : m.delivered;
  const title = bisTitle(r);
  if (!date || +date.slice(0, 4) !== year) return null;
  if (notMemberWhenSpeaking(role)) return { skip: { date, title, status: 'not a member when speaking' } };
  if (nonVotingActing(m, date)) return { skip: { date, title, status: 'acting governor without a vote' } };
  if (!isRateSetterOn(m, date)) return { skip: { date, title, status: bank === 'FED' ? 'bank not voting that year' : 'not yet in the euro area' } };
  if (!isEnglishText(r.text)) return { skip: { date, title, status: 'not in English' } };
  return { entry: { date, title, url: r.url, text: r.text, speaker: m.speaker, institution: m.institution, bank } };
}

const byDate = (a: BisHistoryEntry, b: BisHistoryEntry) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title);

export function bisHistoryEntries(rows: BisRow[], bank: 'FED' | 'ECB', year: number): { entries: BisHistoryEntry[]; skipped: BisSkip[] } {
  const entries: BisHistoryEntry[] = [], skipped: BisSkip[] = [];
  for (const r of rows) {
    const x = bisEntryOf(r, bank, year);
    if (x && 'entry' in x) entries.push(x.entry); else if (x) skipped.push(x.skip);
  }
  return { entries: entries.sort(byDate), skipped };
}

/**
 * A year's archive (the zip as downloaded), read as a stream: only the rows of our rate-setters are kept, so the
 * edge function never holds the whole 20MB text or every row at once.
 */
export async function bisArchiveEntries(zip: Uint8Array, bank: 'FED' | 'ECB', year: number): Promise<{ entries: BisHistoryEntry[]; skipped: BisSkip[] }> {
  const entries: BisHistoryEntry[] = [], skipped: BisSkip[] = [];
  let ix: Columns | null = null;
  const csv = new CsvStream(r => {
    if (!ix) { ix = columnsOf(r); return; }
    const x = bisEntryOf(rowOf(r, ix), bank, year);
    if (x && 'entry' in x) entries.push(x.entry); else if (x) skipped.push(x.skip);
  });
  const reader = unzipFirstText(zip).getReader();
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    csv.push(value);
  }
  csv.end();
  return { entries: entries.sort(byDate), skipped };
}
