// ─────────────────────────────────────────────────────────────────────────────
// Layer 3 normalization weights: dynamic time-decay + contextual hierarchy
// Shared by sentiment-analysis and any other function that aggregates scores.
// Mirrored on the client in src/lib/scoring-weights.ts — keep both in sync.
// ─────────────────────────────────────────────────────────────────────────────

export interface WeightableItem {
  bank: string;
  source: string;
  item_date: string;
  title: string;
  is_statistical: boolean;
  net_score: number;
  label?: string;
  stat_weight?: number;
}

// Verified policy meeting calendar (decision dates) — mirrors src/data/meeting-schedule.ts
export const MEETINGS_2026: Record<string, string[]> = {
  FED: ['2025-12-10', '2026-01-28', '2026-03-18', '2026-04-29', '2026-06-17', '2026-07-29', '2026-09-16', '2026-10-28', '2026-12-09'],
  ECB: ['2025-12-18', '2026-02-05', '2026-03-19', '2026-04-30', '2026-06-11', '2026-07-23', '2026-09-10', '2026-10-29', '2026-12-17'],
};

/**
 * Realized policy actions in basis points (+ hike / − cut / 0 hold).
 * Mirrors the `bps` field in src/data/meeting-schedule.ts.
 */
export const POLICY_ACTIONS: Record<string, { date: string; bps: number }[]> = {
  // Fed: change in the federal funds target range (upper bound).
  FED: [
    { date: '2015-01-28', bps: 0 }, { date: '2015-03-18', bps: 0 }, { date: '2015-04-29', bps: 0 }, { date: '2015-06-17', bps: 0 },
    { date: '2015-07-29', bps: 0 }, { date: '2015-09-17', bps: 0 }, { date: '2015-10-28', bps: 0 }, { date: '2015-12-16', bps: 25 },
    { date: '2016-01-27', bps: 0 }, { date: '2016-03-16', bps: 0 }, { date: '2016-04-27', bps: 0 }, { date: '2016-06-15', bps: 0 },
    { date: '2016-07-27', bps: 0 }, { date: '2016-09-21', bps: 0 }, { date: '2016-11-02', bps: 0 }, { date: '2016-12-14', bps: 25 },
    { date: '2017-02-01', bps: 0 }, { date: '2017-03-15', bps: 25 }, { date: '2017-05-03', bps: 0 }, { date: '2017-06-14', bps: 25 },
    { date: '2017-07-26', bps: 0 }, { date: '2017-09-20', bps: 0 }, { date: '2017-11-01', bps: 0 }, { date: '2017-12-13', bps: 25 },
    { date: '2018-01-31', bps: 0 }, { date: '2018-03-21', bps: 25 }, { date: '2018-05-02', bps: 0 }, { date: '2018-06-13', bps: 25 },
    { date: '2018-08-01', bps: 0 }, { date: '2018-09-26', bps: 25 }, { date: '2018-11-08', bps: 0 }, { date: '2018-12-19', bps: 25 },
    { date: '2019-01-30', bps: 0 }, { date: '2019-03-20', bps: 0 }, { date: '2019-05-01', bps: 0 }, { date: '2019-06-19', bps: 0 },
    { date: '2019-07-31', bps: -25 }, { date: '2019-09-18', bps: -25 }, { date: '2019-10-30', bps: -25 }, { date: '2019-12-11', bps: 0 },
    { date: '2020-01-29', bps: 0 }, { date: '2020-03-03', bps: -50 }, { date: '2020-03-15', bps: -100 }, { date: '2020-04-29', bps: 0 },
    { date: '2020-06-10', bps: 0 }, { date: '2020-07-29', bps: 0 }, { date: '2020-09-16', bps: 0 }, { date: '2020-11-05', bps: 0 },
    { date: '2020-12-16', bps: 0 },
    { date: '2021-01-27', bps: 0 }, { date: '2021-03-17', bps: 0 }, { date: '2021-04-28', bps: 0 }, { date: '2021-06-16', bps: 0 },
    { date: '2021-07-28', bps: 0 }, { date: '2021-09-22', bps: 0 }, { date: '2021-11-03', bps: 0 }, { date: '2021-12-15', bps: 0 },
    { date: '2022-01-26', bps: 0 }, { date: '2022-03-16', bps: 25 }, { date: '2022-05-04', bps: 50 }, { date: '2022-06-15', bps: 75 },
    { date: '2022-07-27', bps: 75 }, { date: '2022-09-21', bps: 75 }, { date: '2022-11-02', bps: 75 }, { date: '2022-12-14', bps: 50 },
    { date: '2023-02-01', bps: 25 }, { date: '2023-03-22', bps: 25 }, { date: '2023-05-03', bps: 25 }, { date: '2023-06-14', bps: 0 },
    { date: '2023-07-26', bps: 25 }, { date: '2023-09-20', bps: 0 }, { date: '2023-11-01', bps: 0 }, { date: '2023-12-13', bps: 0 },
    { date: '2024-01-31', bps: 0 }, { date: '2024-03-20', bps: 0 }, { date: '2024-05-01', bps: 0 }, { date: '2024-06-12', bps: 0 },
    { date: '2024-07-31', bps: 0 }, { date: '2024-09-18', bps: -50 }, { date: '2024-11-07', bps: -25 }, { date: '2024-12-18', bps: -25 },
    { date: '2025-01-29', bps: 0 }, { date: '2025-03-19', bps: 0 }, { date: '2025-05-07', bps: 0 },
    { date: '2025-06-18', bps: 0 }, { date: '2025-07-30', bps: 0 },
    { date: '2025-09-17', bps: -25 }, { date: '2025-10-29', bps: -25 },
    { date: '2025-12-10', bps: -25 }, { date: '2026-01-28', bps: 0 },
    { date: '2026-03-18', bps: 0 }, { date: '2026-04-29', bps: 0 },
    { date: '2026-06-17', bps: 0 }, { date: '2026-07-29', bps: 0 },
    { date: '2026-09-16', bps: 25 },
  ],
  // ECB: change in the deposit facility rate.
  ECB: [
    { date: '2015-01-22', bps: 0 }, { date: '2015-03-05', bps: 0 }, { date: '2015-04-15', bps: 0 }, { date: '2015-06-03', bps: 0 },
    { date: '2015-07-16', bps: 0 }, { date: '2015-09-03', bps: 0 }, { date: '2015-10-22', bps: 0 }, { date: '2015-12-03', bps: -10 },
    { date: '2016-01-21', bps: 0 }, { date: '2016-03-10', bps: -10 }, { date: '2016-04-21', bps: 0 }, { date: '2016-06-02', bps: 0 },
    { date: '2016-07-21', bps: 0 }, { date: '2016-09-08', bps: 0 }, { date: '2016-10-20', bps: 0 }, { date: '2016-12-08', bps: 0 },
    { date: '2017-01-19', bps: 0 }, { date: '2017-03-09', bps: 0 }, { date: '2017-04-27', bps: 0 }, { date: '2017-06-08', bps: 0 },
    { date: '2017-07-20', bps: 0 }, { date: '2017-09-07', bps: 0 }, { date: '2017-10-26', bps: 0 }, { date: '2017-12-14', bps: 0 },
    { date: '2018-01-25', bps: 0 }, { date: '2018-03-08', bps: 0 }, { date: '2018-04-26', bps: 0 }, { date: '2018-06-14', bps: 0 },
    { date: '2018-07-26', bps: 0 }, { date: '2018-09-13', bps: 0 }, { date: '2018-10-25', bps: 0 }, { date: '2018-12-13', bps: 0 },
    { date: '2019-01-24', bps: 0 }, { date: '2019-03-07', bps: 0 }, { date: '2019-04-10', bps: 0 }, { date: '2019-06-06', bps: 0 },
    { date: '2019-07-25', bps: 0 }, { date: '2019-09-12', bps: -10 }, { date: '2019-10-24', bps: 0 }, { date: '2019-12-12', bps: 0 },
    { date: '2020-01-23', bps: 0 }, { date: '2020-03-12', bps: 0 }, { date: '2020-04-30', bps: 0 }, { date: '2020-06-04', bps: 0 },
    { date: '2020-07-16', bps: 0 }, { date: '2020-09-10', bps: 0 }, { date: '2020-10-29', bps: 0 }, { date: '2020-12-10', bps: 0 },
    { date: '2021-01-21', bps: 0 }, { date: '2021-03-11', bps: 0 }, { date: '2021-04-22', bps: 0 }, { date: '2021-06-10', bps: 0 },
    { date: '2021-07-22', bps: 0 }, { date: '2021-09-09', bps: 0 }, { date: '2021-10-28', bps: 0 }, { date: '2021-12-16', bps: 0 },
    { date: '2022-02-03', bps: 0 }, { date: '2022-03-10', bps: 0 }, { date: '2022-04-14', bps: 0 }, { date: '2022-06-09', bps: 0 },
    { date: '2022-07-21', bps: 50 }, { date: '2022-09-08', bps: 75 }, { date: '2022-10-27', bps: 75 }, { date: '2022-12-15', bps: 50 },
    { date: '2023-02-02', bps: 50 }, { date: '2023-03-16', bps: 50 }, { date: '2023-05-04', bps: 25 }, { date: '2023-06-15', bps: 25 },
    { date: '2023-07-27', bps: 25 }, { date: '2023-09-14', bps: 25 }, { date: '2023-10-26', bps: 0 }, { date: '2023-12-14', bps: 0 },
    { date: '2024-01-25', bps: 0 }, { date: '2024-03-07', bps: 0 }, { date: '2024-04-11', bps: 0 }, { date: '2024-06-06', bps: -25 },
    { date: '2024-07-18', bps: 0 }, { date: '2024-09-12', bps: -25 }, { date: '2024-10-17', bps: -25 }, { date: '2024-12-12', bps: -25 },
    { date: '2025-01-30', bps: -25 },
    { date: '2025-03-06', bps: -25 }, { date: '2025-04-17', bps: -25 },
    { date: '2025-06-05', bps: -25 }, { date: '2025-07-24', bps: 0 },
    { date: '2025-09-11', bps: 0 }, { date: '2025-10-30', bps: 0 },
    { date: '2025-12-18', bps: 0 }, { date: '2026-02-05', bps: 0 },
    { date: '2026-03-19', bps: 0 }, { date: '2026-04-30', bps: 0 },
    { date: '2026-06-11', bps: 25 }, { date: '2026-07-23', bps: 0 },
    { date: '2026-09-10', bps: 25 },
  ],
};

/** Policy rate before the first action listed above (Fed: upper bound of the target range, 0.25% in January 2015; ECB: deposit rate, −0.20%). */
const RATE_BEFORE_ACTIONS: Record<string, number> = { FED: 0.25, ECB: -0.20 };

/** Current policy rate implied by POLICY_ACTIONS, e.g. "3.75–4.00%" (Fed) or "2.50%" (ECB deposit facility). */
export function currentPolicyRate(bank: string, now: Date = new Date()): string {
  const b = bank.toUpperCase();
  const today = now.toISOString().split('T')[0];
  const upper = (RATE_BEFORE_ACTIONS[b] ?? 0) + (POLICY_ACTIONS[b] || []).filter(a => a.date <= today).reduce((s, a) => s + a.bps, 0) / 100;
  return b === 'FED' ? `${(upper - 0.25).toFixed(2)}–${upper.toFixed(2)}%` : `${upper.toFixed(2)}%`;
}

/** Weight of the realized-action anchor inside the headline aggregate. */
export const ANCHOR_OMEGA = 0.35;

/** Published anchor parameters — mirrored in src/lib/scoring-weights.ts. */
export const ANCHOR_PARAMS = {
  window_days: 180,
  half_life_days: 120,
  score_per_25bp: 0.45,
  clamp: 0.7,
  omega: ANCHOR_OMEGA,
  formula: 'anchor = clamp(Σ (bps/25 × 0.45 × 0.5^(age/120)), ±0.70)',
  calendar: '_shared/scoring-weights.ts POLICY_ACTIONS (verified decision dates)',
} as const;

export interface AnchorAction {
  date: string;
  bps: number;
  age_days: number;
  decay: number;
  contribution: number;
}

export interface PolicyAnchor {
  score: number;
  net_bps: number;
  last: { date: string; bps: number } | null;
  provenance: {
    params: typeof ANCHOR_PARAMS;
    actions: AnchorAction[];
    raw: number;
    clamped: boolean;
    computed_at: string;
  };
}

/**
 * Realized-action anchor: the stance implied by what the bank actually DID,
 * recency-weighted over the trailing 180 days (120d half-life). A 25bp move
 * maps to ±0.45 per 25bp before decay; the anchor is clamped to ±0.70. Each
 * contributing decision is returned so the number can be re-derived by hand.
 */
export function policyActionAnchor(bank: string, now: Date = new Date()): PolicyAnchor {
  const actions = POLICY_ACTIONS[bank.toUpperCase()] || [];
  let num = 0;
  let netBps = 0;
  let last: { date: string; bps: number } | null = null;
  const used: AnchorAction[] = [];
  for (const a of actions) {
    const age = (now.getTime() - new Date(a.date + 'T00:00:00Z').getTime()) / 86400000;
    if (age < 0 || age > ANCHOR_PARAMS.window_days) continue;
    if (!last || a.date > last.date) last = a;
    const decay = Math.pow(0.5, age / ANCHOR_PARAMS.half_life_days);
    const contribution = (a.bps / 25) * ANCHOR_PARAMS.score_per_25bp * decay;
    num += contribution;
    netBps += a.bps;
    used.push({
      date: a.date,
      bps: a.bps,
      age_days: Math.round(age),
      decay: Math.round(decay * 1000) / 1000,
      contribution: Math.round(contribution * 1000) / 1000,
    });
  }
  const score = Math.round(Math.max(-ANCHOR_PARAMS.clamp, Math.min(ANCHOR_PARAMS.clamp, num)) * 1000) / 1000;
  return {
    score,
    net_bps: netBps,
    last,
    provenance: {
      params: ANCHOR_PARAMS,
      actions: used.sort((x, y) => (x.date < y.date ? 1 : -1)),
      raw: Math.round(num * 1000) / 1000,
      clamped: Math.abs(num) > ANCHOR_PARAMS.clamp,
      computed_at: new Date().toISOString(),
    },
  };
}




const DAY = 86400000;

function daysBetween(a: Date, b: Date): number {
  return (a.getTime() - b.getTime()) / DAY;
}

/**
 * Dynamic half-life: the market's memory shortens as a decision approaches and
 * resets immediately after one, because pre-meeting guidance supersedes older talk.
 *   - within 5 days of the next meeting      →  7d half-life (very reactive)
 *   - within 14 days of the next meeting     → 10d
 *   - within 5 days after the last meeting   →  8d (fresh regime)
 *   - otherwise                              → 21d (baseline)
 */
export function dynamicHalfLife(bank: string, now: Date = new Date()): number {
  const dates = (MEETINGS_2026[bank.toUpperCase()] || []).map(d => new Date(d + 'T00:00:00Z'));
  if (!dates.length) return 21;
  let toNext = Infinity;
  let sinceLast = Infinity;
  for (const d of dates) {
    const delta = daysBetween(d, now);
    if (delta >= 0) toNext = Math.min(toNext, delta);
    else sinceLast = Math.min(sinceLast, -delta);
  }
  if (toNext <= 5) return 7;
  if (toNext <= 14) return 10;
  if (sinceLast <= 5) return 8;
  return 21;
}

/** Exponential decay weight: 0.5 ** (age / halfLife), floored so old items never vanish entirely. */
export function decayWeight(itemDate: string, halfLifeDays: number, now: Date = new Date()): number {
  const age = Math.max(0, daysBetween(now, new Date(itemDate + 'T00:00:00Z')));
  return Math.max(0.01, Math.pow(0.5, age / halfLifeDays));
}

export type Tier = 1 | 2 | 3 | 4;

const TIER_MULTIPLIER: Record<Tier, number> = {
  1: 1.0,  // binding policy signal
  2: 0.7,  // deliberation record / sworn testimony
  3: 0.4,  // individual commentary
  4: 0.1,  // operational, administrative, non-monetary
};

const TIER_1 = /monetary policy (statement|decision)|policy decision|fomc statement|press conf|rate decision|combined monetary policy|introductory statement|summary of economic projections|fomc sep/i;
const TIER_2 = /minutes|account|testimony|semiannual|monetary policy report/i;
const TIER_3 = /speech|remarks|keynote|lecture|interview|media|blog|podcast|panel|op-?ed/i;
const TIER_4 = /digital euro|payment|target2|t2s|banknote|supervis|ssm|resolution|balance sheet|financial stability review|annual report|appointment|obituar|award|conference announcement|call for papers|vacanc/i;

/** Contextual hierarchy: what kind of document is this, and how binding is it? */
export function documentTier(source: string, title: string): Tier {
  const t = `${source} ${title}`;
  if (TIER_4.test(t)) return 4;
  if (TIER_1.test(t)) return 1;
  if (TIER_2.test(t)) return 2;
  if (TIER_3.test(t)) return 3;
  return 3;
}

export function tierMultiplier(source: string, title: string): number {
  return TIER_MULTIPLIER[documentTier(source, title)];
}

/** Full Layer-3 weight for one item. */
export function itemWeight(it: WeightableItem, halfLifeDays: number, now: Date = new Date()): number {
  const decay = decayWeight(it.item_date, halfLifeDays, now);
  if (it.is_statistical) {
    // Statistical items carry their own reliability weight (1–3 in the metric table).
    const w = it.stat_weight && it.stat_weight > 0 ? Math.min(3, it.stat_weight) / 2 : 0.5;
    return decay * w;
  }
  return decay * tierMultiplier(it.source || '', it.title || '');
}

export function sentimentLabel(avg: number): string {
  if (avg <= -0.5) return 'STRONGLY DOVISH';
  if (avg < -0.1) return 'DOVISH';
  if (avg >= 0.5) return 'STRONGLY HAWKISH';
  if (avg > 0.1) return 'HAWKISH';
  return 'NEUTRAL';
}

export interface Aggregate {
  avg: number;
  n: number;
  dist: Record<string, number>;
  sentiment: string;
  half_life_days: number;
  tier_mix?: Record<string, number>;
}

/** Chairs/Presidents speak for the committee, so they are exempt from the cap. */
// Chairs/Presidents and their deputies, current and since 2015: Yellen (Fed Chair to 3 Feb 2018), Draghi (ECB
// President to 31 Oct 2019), Fed Vice Chairs Fischer (2014–2017) and Clarida (2018–2022), ECB Vice-President
// Constâncio (to 31 May 2018). Brainard is not listed: a name rule would also exempt her years as a governor.
const CHAIR_NAMES = /powell|warsh|lagarde|chair|president|jefferson|de guindos|vuj[cč]i[cć]|yellen|draghi|fischer|clarida|const[aâ]ncio/i;

/** Pull the speaker out of a communication title ("Nagel: Act now …"). */
function speakerOf(title: string): string | null {
  const t = (title || '').trim();
  const colon = t.indexOf(':');
  if (colon > 1 && colon < 60) {
    const head = t.slice(0, colon);
    if (/\b(the|and|for|report|statement|minutes|account|update|review)\b/i.test(head)) return null;
    const first = head.split(/,|&| and /i)[0].trim();
    if (first.length >= 3 && first.length <= 40) return first.toLowerCase().replace(/\s+/g, ' ');
  }
  const m = t.match(/^([\p{L}][\p{L}.'-]+),\s/u); // "Cook, Outlook for …"
  if (m) return m[1].toLowerCase();
  return null;
}

/**
 * Concentration cap: no single (non-chair) speaker may contribute more than
 * MAX_SPEAKER_SHARE of the total weight of the aggregate. Excess weight is
 * scaled down proportionally across that speaker's items.
 */
export const MAX_SPEAKER_SHARE = 0.10;

export function capSpeakerWeights(items: WeightableItem[], weights: number[]): number[] {
  const w = [...weights];
  const groups = new Map<string, number[]>();
  items.forEach((it, i) => {
    if (it.is_statistical) return;
    const sp = speakerOf(it.title);
    if (!sp || CHAIR_NAMES.test(sp)) return;
    if (!groups.has(sp)) groups.set(sp, []);
    groups.get(sp)!.push(i);
  });
  if (!groups.size) return w;
  for (let pass = 0; pass < 5; pass++) {
    const total = w.reduce((s, v) => s + v, 0);
    if (total <= 0) break;
    let changed = false;
    for (const idxs of groups.values()) {
      const sum = idxs.reduce((s, i) => s + w[i], 0);
      const cap = MAX_SPEAKER_SHARE * total;
      if (sum > cap + 1e-9) {
        const f = cap / sum;
        for (const i of idxs) w[i] *= f;
        changed = true;
      }
    }
    if (!changed) break;
  }
  return w;
}

/**
 * Weighted aggregate: exponential time-decay × contextual tier × statistical
 * reliability, with a 10% per-speaker concentration cap.
 */
export function weightedAggregate(sub: WeightableItem[], bank?: string, now: Date = new Date()): Aggregate {
  const scored = sub.filter(i => Math.abs(i.net_score) > 0.001);
  const inferredBank = bank || scored[0]?.bank || 'FED';
  const halfLife = dynamicHalfLife(inferredBank, now);
  if (!scored.length) {
    return { avg: 0, n: 0, dist: {}, sentiment: 'NEUTRAL', half_life_days: halfLife };
  }
  const weights = capSpeakerWeights(scored, scored.map(it => itemWeight(it, halfLife, now)));
  let num = 0;
  let den = 0;
  const dist: Record<string, number> = {};
  const tierMix: Record<string, number> = {};
  scored.forEach((it, i) => {
    const w = weights[i];
    num += it.net_score * w;
    den += w;
    const lb = it.label || (it.net_score > 0.1 ? 'hawkish' : it.net_score < -0.1 ? 'dovish' : 'neutral');
    dist[lb] = (dist[lb] || 0) + 1;
    if (!it.is_statistical) {
      const tier = 'T' + documentTier(it.source || '', it.title || '');
      tierMix[tier] = (tierMix[tier] || 0) + 1;
    }
  });
  const avg = den > 0 ? Math.round((num / den) * 1000) / 1000 : 0;
  return { avg, n: scored.length, dist, sentiment: sentimentLabel(avg), half_life_days: halfLife, tier_mix: tierMix };
}

// ─────────────────────────────────────────────────────────────────────────────
// LAYER 4 — Aggregate scoring & market alignment
//   Aggregate = α · S_text + (1 − α) · S_stats
// α is dynamic: it rises when communication is fresh (post-meeting guidance,
// pre-meeting signalling) and falls when the newest input is a macro release.
// ─────────────────────────────────────────────────────────────────────────────

export interface BlendResult extends Aggregate {
  alpha: number;
  text: { avg: number; n: number };
  stats: { avg: number; n: number };
  omega: number;
  anchor: PolicyAnchor;
  narrative: number;
  /** How the headline was assembled, for the provenance panel. */
  provenance: {
    formula: string;
    alpha: number;
    omega: number;
    comms_avg: number;
    comms_n: number;
    stats_avg: number;
    stats_n: number;
    narrative: number;
    anchor_score: number;
    half_life_days: number;
    computed_at: string;
  };

}


function freshestAge(items: WeightableItem[], now: Date): number {
  let best = Infinity;
  for (const i of items) {
    const age = Math.max(0, daysBetween(now, new Date(i.item_date + 'T00:00:00Z')));
    if (age < best) best = age;
  }
  return best;
}

/**
 * Dynamic α from relative freshness of the two channels.
 * Base 0.6 on text, shifted up to ±0.2 toward whichever channel spoke last,
 * and pushed toward text inside two weeks of a decision (guidance dominates).
 */
export function dynamicAlpha(
  textItems: WeightableItem[],
  statItems: WeightableItem[],
  bank?: string,
  now: Date = new Date(),
): number {
  if (!textItems.length) return 0;
  if (!statItems.length) return 1;
  const tAge = freshestAge(textItems, now);
  const sAge = freshestAge(statItems, now);
  let alpha = 0.6;
  const gap = Math.max(-14, Math.min(14, sAge - tAge)); // >0 → text is fresher
  alpha += (gap / 14) * 0.2;
  if (bank && dynamicHalfLife(bank, now) <= 10) alpha += 0.05; // meeting imminent
  return Math.round(Math.max(0.35, Math.min(0.85, alpha)) * 100) / 100;
}

/** Layer-4 blended aggregate across the NLP and quantitative channels. */
export function blendedAggregate(all: WeightableItem[], bank?: string, now: Date = new Date()): BlendResult {
  const textItems = all.filter(i => !i.is_statistical);
  const statItems = all.filter(i => i.is_statistical);
  const t = weightedAggregate(textItems, bank, now);
  const s = weightedAggregate(statItems, bank, now);
  const alpha = dynamicAlpha(
    textItems.filter(i => Math.abs(i.net_score) > 0.001),
    statItems.filter(i => Math.abs(i.net_score) > 0.001),
    bank,
    now,
  );
  const narrative = Math.round((alpha * t.avg + (1 - alpha) * s.avg) * 1000) / 1000;
  const anchor = policyActionAnchor(bank || 'FED', now);
  const omega = ANCHOR_OMEGA;
  const avg = Math.round(((1 - omega) * narrative + omega * anchor.score) * 1000) / 1000;
  const dist: Record<string, number> = { ...t.dist };
  for (const [k, v] of Object.entries(s.dist)) dist[k] = (dist[k] || 0) + v;
  return {
    avg,
    n: t.n + s.n,
    dist,
    sentiment: sentimentLabel(avg),
    half_life_days: t.half_life_days,
    tier_mix: t.tier_mix,
    alpha,
    omega,
    anchor,
    narrative,
    text: { avg: t.avg, n: t.n },

    stats: { avg: s.avg, n: s.n },
    provenance: {
      formula: 'headline = (1-ω)·[α·comms + (1-α)·stats] + ω·anchor',
      alpha,
      omega,
      comms_avg: t.avg,
      comms_n: t.n,
      stats_avg: s.avg,
      stats_n: s.n,
      narrative,
      anchor_score: anchor.score,
      half_life_days: t.half_life_days,
      computed_at: new Date().toISOString(),
    },
  };
}


// ─────────────────────────────────────────────────────────────────────────────
// The published index: the exact numbers the Dashboard shows (headline, comms-only,
// stats-only), for functions that consume the stance rather than recompute it.
// Mirrors commsWindow / publishedIndex in src/lib/scoring-weights.ts.
// ─────────────────────────────────────────────────────────────────────────────

export const COMMS_WINDOW_DAYS = 45;
export const STATS_WINDOW_DAYS = 60;

function lastMeetingDate(bank: string, now: Date = new Date()): string | null {
  const today = now.toISOString().split('T')[0];
  const past = (MEETINGS_2026[bank.toUpperCase()] || []).filter(d => d <= today).sort();
  return past.length ? past[past.length - 1] : null;
}

/** Communications in the trailing window, plus binding (tier-1) documents since the last meeting. */
export function commsWindow<T extends WeightableItem>(items: T[], bank: string, days: number, now: Date = new Date()): T[] {
  const cutoff = new Date(now.getTime() - days * DAY).toISOString().split('T')[0];
  const lastMeeting = lastMeetingDate(bank, now);
  return items.filter(i => {
    if (i.bank !== bank.toUpperCase() || i.is_statistical) return false;
    if (i.item_date >= cutoff) return true;
    return !!lastMeeting && documentTier(i.source || '', i.title || '') === 1 && i.item_date >= lastMeeting;
  });
}

/** Headline (avg), comms-only (text.avg) and stats-only (stats.avg), as on the Dashboard. */
export function publishedIndex(items: WeightableItem[], bank: string, now: Date = new Date()): BlendResult {
  const statCut = new Date(now.getTime() - STATS_WINDOW_DAYS * DAY).toISOString().split('T')[0];
  const comms = commsWindow(items, bank, COMMS_WINDOW_DAYS, now);
  const stats = items.filter(i => i.bank === bank.toUpperCase() && i.is_statistical && i.item_date >= statCut);
  return blendedAggregate([...comms, ...stats], bank, now);
}
