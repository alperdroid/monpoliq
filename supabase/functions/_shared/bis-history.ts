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

import { classifyMember, deliveredDate, type BisItem, type MemberSpeech } from './member-sources.ts';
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

/** The first file of a zip archive, read through its central directory (stored or deflated). */
export async function unzipFirst(zip: Uint8Array): Promise<Uint8Array> {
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
  const data = zip.subarray(start, start + size);
  if (method === 0) return data;
  if (method !== 8) throw new Error(`zip method ${method} not supported`);
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** RFC 4180 CSV: quoted fields may hold commas, doubled quotes and line breaks. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], field = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; }
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows;
}

export interface BisRow { url: string; title: string; description: string; date: string; text: string; author: string }

/** The archive's rows by column name. */
export function bisRows(csv: string): BisRow[] {
  const [head, ...rest] = parseCsv(csv);
  if (!head) return [];
  const col = (n: string) => head.indexOf(n);
  const ix = { url: col('url'), title: col('title'), description: col('description'), date: col('date'), text: col('text'), author: col('author') };
  if (Object.values(ix).some(i => i < 0)) throw new Error('BIS archive: unexpected columns ' + head.join(','));
  return rest.map(r => ({
    url: r[ix.url] ?? '', title: (r[ix.title] ?? '').trim(), description: (r[ix.description] ?? '').replace(/\s+/g, ' ').trim(),
    date: (r[ix.date] ?? '').slice(0, 10), text: r[ix.text] ?? '', author: (r[ix.author] ?? '').trim(),
  }));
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
export function bisHistoryEntries(rows: BisRow[], bank: 'FED' | 'ECB', year: number): { entries: BisHistoryEntry[]; skipped: BisSkip[] } {
  const entries: BisHistoryEntry[] = [], skipped: BisSkip[] = [];
  for (const r of rows) {
    const role = rolePhrase(r.description, r.author);
    const item: BisItem = {
      title: r.title, speaker: r.author.replace(/^(Dr|Mr|Ms|Mrs|Prof)\.?\s+/i, ''), description: role,
      url: r.url, pdf: null, published: r.date, delivered: deliveredDate(r.description),
    };
    const m = classifyMember(item);
    if (!m || m.bank !== bank) continue;
    const date = /^\d{4}-\d{2}-\d{2}$/.test(r.date) ? r.date : m.delivered;
    const title = bisTitle(r);
    if (!date || +date.slice(0, 4) !== year) continue;
    if (notMemberWhenSpeaking(role)) { skipped.push({ date, title, status: 'not a member when speaking' }); continue; }
    if (!isRateSetterOn(m, date)) { skipped.push({ date, title, status: bank === 'FED' ? 'bank not voting that year' : 'not yet in the euro area' }); continue; }
    if (!isEnglishText(r.text)) { skipped.push({ date, title, status: 'not in English' }); continue; }
    entries.push({ date, title, url: r.url, text: r.text, speaker: m.speaker, institution: m.institution, bank });
  }
  entries.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
  return { entries, skipped };
}
