// ─────────────────────────────────────────────────────────────────────────────
// LAYER 3 — Signal normalization: speaker calibration
// A known hawk sounding neutral is a dovish signal. Every individual's score is
// standardized against their own historical baseline so that what enters the
// aggregate is the DEVIATION from their personal bias, not the raw tone.
// ─────────────────────────────────────────────────────────────────────────────

import { BUNDESBANK_PRESIDENT, BUNDESBANK_SOURCE } from './bundesbank.ts';

export interface CalibratableItem {
  bank: string;
  source: string;
  item_date: string;
  title: string;
  is_statistical: boolean;
  net_score: number;
  label: string;
  reasons: string[];
  policy_dimensions?: Record<string, unknown> | null;
}

// Fed Chair (Powell until 22 May 2026, then Warsh) and ECB President (Lagarde until 7 Feb 2027), by the item's date.
const CHAIRS: { re: RegExp; from?: string; until?: string }[] = [
  { re: /powell/i, until: '2026-05-22' },
  { re: /warsh/i, from: '2026-05-22' },
  { re: /lagarde/i, until: '2027-02-07' },   // successor: add when appointed
];
const isChair = (speaker: string, date: string) =>
  CHAIRS.some(c => c.re.test(speaker) && (!c.from || date >= c.from) && (!c.until || date < c.until));

/** Pull the speaker out of a communication title ("Nagel: Act now …", "Lagarde, Vujčić: …"). */
export function extractSpeaker(title: string): string | null {
  const t = (title || '').trim();
  const colon = t.indexOf(':');
  if (colon > 1 && colon < 60) {
    const head = t.slice(0, colon);
    // Reject headline fragments that are clearly not names.
    if (/\b(the|and|for|report|statement|minutes|account|update|review)\b/i.test(head)) return null;
    const first = head.split(/,|&| and /i)[0].trim();
    if (first.length >= 3 && first.length <= 40 && /^[\p{L}\s.'-]+$/u.test(first)) {
      return first.replace(/\s+/g, ' ');
    }
  }
  const by = t.match(/\bby ([\p{L}][\p{L}\s.'-]{2,38})$/u);
  if (by) return by[1].trim();
  return null;
}

const ROLE = String.raw`(?:Chair(?:man)?|Vice Chair(?: for Supervision)?|Governor|President)`;
const SUFFIX = /^(jr\.?|sr\.?|ii|iii)$/i;

/**
 * The speaker of a communication, as one key per person: the surname, lower case.
 * Reads "Name: Title" (ECB, BIS, regional Fed sites), the Fed Board's "Surname, Title" (source
 * 'Fed Speech'), "… by Chair/Governor Name …" titles and the Bundesbank feed (its President), so one member's items share one baseline
 * whatever the feed ("Philip R. Lane" and "Philip Lane", "Chair Powell" and "Powell").
 */
export function speakerKey(title: string, source = ''): string | null {
  const t = (title || '').trim();
  let name: string | null = null;
  const role = t.match(new RegExp(String.raw`\bby ${ROLE}\s+((?:[\p{Lu}][\p{L}.'-]*\s*){1,4})`, 'u'));
  if (role) name = role[1];
  // the Bundesbank feed keeps the President's own items only, and their titles do not name him
  else if (source === BUNDESBANK_SOURCE) name = BUNDESBANK_PRESIDENT;
  else if (/^fed speech$/i.test(source)) {
    const m = t.match(/^([\p{Lu}][\p{L}'-]+(?: [\p{Lu}][\p{L}'-]+)?), /u);
    if (m) name = m[1];
  }
  if (!name) name = extractSpeaker(t);
  if (!name) return null;
  const words = name.replace(new RegExp(String.raw`^${ROLE}\s+`, 'u'), '').trim().split(/\s+/).filter(w => !SUFFIX.test(w));
  const last = words[words.length - 1]?.replace(/[.,]+$/, '');
  return last && last.length >= 2 ? last.toLowerCase() : null;
}

export interface SpeakerBaseline {
  speaker: string;
  mean: number;
  sd: number;
  n: number;
}

/** A stored communication for baselines: its title, its uncalibrated score and its Layer-1 relevance. */
export interface BaselineRow { title: string; raw: number; relevance?: string | null; source?: string | null }

/** The uncalibrated score of a stored row: raw_score when the row was calibrated, else net_score. */
export function rawScoreOf(netScore: number, pd: { raw_score?: unknown; calibrated_score?: unknown } | null | undefined): number {
  const raw = Number(pd?.raw_score), cal = Number(pd?.calibrated_score);
  return pd && Number.isFinite(raw) && Number.isFinite(cal) && Math.abs(cal - netScore) < 1e-9 ? raw : netScore;
}

/** Per-speaker mean and spread of UNCALIBRATED scores (at least 4 items), operational items excluded. */
export function baselinesFrom(rows: BaselineRow[]): Map<string, SpeakerBaseline> {
  const out = new Map<string, SpeakerBaseline>();
  const buckets = new Map<string, number[]>();
  for (const r of rows) {
    if (r.relevance === 'operational') continue;   // never scored: not part of anyone's tone
    const key = speakerKey(r.title, r.source ?? '');
    if (!key) continue;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key)!.push(Number(r.raw) || 0);
  }
  for (const [key, vals] of buckets) {
    if (vals.length < 4) continue; // too thin to be a baseline
    const mean = vals.reduce((s, v) => s + v, 0) / vals.length;
    const variance = vals.reduce((s, v) => s + (v - mean) ** 2, 0) / vals.length;
    out.set(key, {
      speaker: key,
      mean: Math.round(mean * 1000) / 1000,
      sd: Math.max(0.05, Math.sqrt(variance)),
      n: vals.length,
    });
  }
  return out;
}

/** Build per-speaker baselines from the bank's communication history (uncalibrated scores). */
export async function loadSpeakerBaselines(
  bank: string,
  sbUrl: string,
  sbKey: string,
): Promise<Map<string, SpeakerBaseline>> {
  try {
    const resp = await fetch(
      `${sbUrl}/rest/v1/sentiment_items?select=title,source,net_score,relevance:policy_dimensions->>relevance,raw:policy_dimensions->>raw_score,cal:policy_dimensions->>calibrated_score&bank=eq.${bank}&is_statistical=eq.false&order=item_date.desc&limit=1500`,
      { headers: { Authorization: 'Bearer ' + sbKey, apikey: sbKey } },
    );
    if (!resp.ok) return new Map();
    const rows: { title: string; source: string | null; net_score: number; relevance: string | null; raw: string | null; cal: string | null }[] = await resp.json();
    return baselinesFrom(rows.map(r => ({
      title: r.title, source: r.source, relevance: r.relevance,
      raw: rawScoreOf(Number(r.net_score) || 0, { raw_score: r.raw == null ? undefined : Number(r.raw), calibrated_score: r.cal == null ? undefined : Number(r.cal) }),
    })));
  } catch (e) {
    console.log('speaker baselines unavailable:', e instanceof Error ? e.message : e);
    return new Map();
  }
}

/**
 * Calibrated score = 0.6 · raw + 0.4 · (personal deviation, in tanh-compressed sigmas).
 * Chairs/Presidents are calibrated more gently (0.75/0.25) because their tone IS
 * the committee line rather than a personal stance.
 */
export function calibrateItem<T extends CalibratableItem>(
  it: T,
  baselines: Map<string, SpeakerBaseline>,
): T {
  if (it.is_statistical) return it;
  // Layer 1 set this aside as non-policy and never scored it; calibrating its placeholder 0 would
  // invent a signal from the speaker's usual tone alone.
  if ((it.policy_dimensions as { relevance?: string } | null | undefined)?.relevance === 'operational') return it;
  const speaker = speakerKey(it.title, it.source);
  if (!speaker) return it;
  const base = baselines.get(speaker);
  if (!base) return it;

  const wRaw = isChair(speaker, it.item_date || '') ? 0.75 : 0.6;
  const z = (it.net_score - base.mean) / base.sd;
  const deviation = Math.tanh(z / 2);
  const calibrated = Math.max(-1, Math.min(1, wRaw * it.net_score + (1 - wRaw) * deviation));
  const rounded = Math.round(calibrated * 1000) / 1000;

  it.policy_dimensions = {
    ...(it.policy_dimensions || {}),
    speaker,
    speaker_baseline: base.mean,
    speaker_sd: Math.round(base.sd * 1000) / 1000,
    speaker_n: base.n,
    raw_score: it.net_score,
    deviation: Math.round(deviation * 1000) / 1000,
    calibrated_score: rounded,
  };
  it.net_score = rounded;
  it.label = rounded > 0.1 ? 'hawkish' : rounded < -0.1 ? 'dovish' : 'neutral';
  it.reasons = [...(it.reasons || []), `layer3:speaker-calibrated(base ${base.mean}, n=${base.n})`];
  return it;
}

export async function applySpeakerCalibration<T extends CalibratableItem>(
  items: T[],
  bank: string,
  sbUrl: string,
  sbKey: string,
): Promise<T[]> {
  const baselines = await loadSpeakerBaselines(bank, sbUrl, sbKey);
  if (!baselines.size) return items;
  let n = 0;
  for (const it of items) {
    const before = it.net_score;
    calibrateItem(it, baselines);
    if (it.net_score !== before) n++;
  }
  console.log(`Layer3 ${bank}: calibrated ${n}/${items.length} items against ${baselines.size} speaker baselines`);
  return items;
}

/**
 * Paging for a write whose work list shrinks as it goes: each call recomputes what is left, so an
 * applying run always takes the first `limit` again (skipping ahead would jump over rows), and stops
 * when nothing was written. A dry run pages through the full list as usual.
 */
export function pageStart(apply: boolean, offset: number): number {
  return apply ? 0 : offset;
}
export function nextOffsetAfter(apply: boolean, offset: number, limit: number, total: number, written: number): number | null {
  if (apply) return written > 0 && total > written ? 0 : null;
  return offset + limit < total ? offset + limit : null;
}
