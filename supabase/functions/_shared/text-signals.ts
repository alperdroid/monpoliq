// ─────────────────────────────────────────────────────────────────────────────
// Text signals, scored with the frozen scorer (scoreText; the scorer itself is untouched):
//   4. Marginal statement tone: only the sentences added to / removed from a statement vs the previous one.
//   5. Press conference: the chair's prepared remarks vs the chair's answers in the Q&A.
//   7. Beige Book: each Federal Reserve district's report.
// Pure functions; tested in tests/text_signals_test.ts.
// ─────────────────────────────────────────────────────────────────────────────

import { scoreText, splitSentences } from './frozen-scorer.ts';

export interface ChunkScore { score: number | null; n: number; label: string | null }

/** Frozen score of a block of text (null when it has no policy-relevant sentence). */
export function scoreChunk(text: string): ChunkScore {
  if (!text || text.trim().length < 20) return { score: null, n: 0, label: null };
  const f = scoreText(text, 0.1, 'general');
  return f.scored ? { score: Math.round(f.net_score * 1000) / 1000, n: f.n_sentences, label: f.label } : { score: null, n: 0, label: null };
}

// ── 4. Marginal statement tone ──

/** Comparable form of a sentence: case, spacing and quote styles ignored; numbers kept (rate levels change). */
export const sentenceKey = (s: string) =>
  s.toLowerCase().replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').replace(/\s([,.;:])/g, '$1').trim();

export interface StatementDelta {
  added: string[];
  removed: string[];
  addedScore: ChunkScore;
  removedScore: ChunkScore;
  /** Tone of what changed: (n_added·score_added − n_removed·score_removed) / (n_added + n_removed). */
  marginal: number | null;
  unchangedShare: number;
}

/** Release furniture that changes every time without saying anything (dateline, release time, contacts). */
const FURNITURE = /for release at|issues fomc statement|monetary policy decisions\s*$|for media inquiries|implementation note|^\W*share\b|-->|\bpress release\b/i;

export function statementDelta(prevText: string, curText: string): StatementDelta {
  const sentences = (t: string) => splitSentences(t).filter(x => !FURNITURE.test(x));
  const prev = sentences(prevText), cur = sentences(curText);
  const prevKeys = new Set(prev.map(sentenceKey)), curKeys = new Set(cur.map(sentenceKey));
  const added = cur.filter(s => !prevKeys.has(sentenceKey(s)));
  const removed = prev.filter(s => !curKeys.has(sentenceKey(s)));
  const addedScore = scoreChunk(added.join(' ')), removedScore = scoreChunk(removed.join(' '));
  const wa = addedScore.score == null ? 0 : addedScore.n, wr = removedScore.score == null ? 0 : removedScore.n;
  const marginal = wa + wr ? Math.round((((addedScore.score ?? 0) * wa) - ((removedScore.score ?? 0) * wr)) / (wa + wr) * 1000) / 1000 : null;
  return { added, removed, addedScore, removedScore, marginal, unchangedShare: cur.length ? Math.round((1 - added.length / cur.length) * 100) / 100 : 0 };
}

/** Vote tally and dissents in an FOMC statement ("... by a 10 – 2 vote", "Voting against the monetary policy action were ..."). */
export interface FomcVote { for: number | null; against: number | null; dissenters: string | null; preferred: 'hike' | 'cut' | null }

export function fomcVote(text: string): FomcVote | null {
  const t = text.replace(/\s+/g, ' ');
  const tally = t.match(/by a (\d+)\s*[–-]\s*(\d+) vote/i);
  const against = t.match(/Voting against (?:this|the) (?:monetary policy )?action (?:was|were) (.{3,200}?)(?:, who\b|(?<!\b[A-Z])\.\s+(?=[A-Z][a-z]{2,}\s)|$)/i);
  const pref = t.match(/who preferred to (raise|lower|maintain|keep)/i);
  const unanimousList = /Voting for (?:this|the) (?:monetary policy )?action were/i.test(t);
  if (!tally && !against && !unanimousList) return null;
  return {
    for: tally ? +tally[1] : null,
    against: tally ? +tally[2] : against ? null : 0,
    dissenters: against ? against[1].trim() : null,
    preferred: pref ? (/raise/i.test(pref[1]) ? 'hike' : /lower/i.test(pref[1]) ? 'cut' : null) : null,
  };
}

// ── 5. Press conference: prepared remarks vs answers ──

export interface PresserSplit { prepared: string; answers: string; questions: number }

/** Speaker labels in Fed transcripts: "CHAIR POWELL." / "CHAIRMAN WARSH." / "MICHELLE SMITH." / "STEVE LIESMAN." */
const FED_LABEL = /(?:^|\s)((?:[A-Z][A-Z'’-]+\.?\s){0,3}[A-Z][A-Z'’-]+)\.\s/g;
const CHAIR_LABEL = /^(?:CHAIR|CHAIRMAN|CHAIRWOMAN)\s+[A-Z'’-]+$/;

/**
 * Fed press conference transcript (plain text from the PDF): the chair's first segment is the prepared
 * statement; every later segment by the chair is an answer. Moderator and reporter segments are dropped.
 */
export function splitFedPresser(text: string): PresserSplit {
  const t = text.replace(/\s+/g, ' ');
  const labels: { name: string; start: number; textStart: number }[] = [];
  for (const m of t.matchAll(FED_LABEL)) {
    const name = m[1].trim();
    if (name.split(' ').length > 4 || name.length < 5) continue;
    const start = (m.index ?? 0) + m[0].indexOf(m[1]);
    labels.push({ name, start, textStart: start + m[1].length + 1 });
  }
  const segs = labels.map((l, i) => ({ name: l.name, text: t.slice(l.textStart, labels[i + 1]?.start ?? t.length).trim() }));
  const firstChair = segs.findIndex(s => CHAIR_LABEL.test(s.name));
  if (firstChair < 0) return { prepared: '', answers: '', questions: 0 };
  const later = segs.slice(firstChair + 1);
  // The moderator calls on reporters, so has the most non-chair turns; every other turn is a question.
  const turns = new Map<string, number>();
  for (const s of later) if (!CHAIR_LABEL.test(s.name)) turns.set(s.name, (turns.get(s.name) ?? 0) + 1);
  const moderator = [...turns.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  return {
    prepared: segs[firstChair].text,
    answers: later.filter(s => CHAIR_LABEL.test(s.name)).map(s => s.text).join(' '),
    questions: later.filter(s => !CHAIR_LABEL.test(s.name) && s.name !== moderator).length,
  };
}

const stripTags = (h: string) => h.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
  .replace(/&#39;|&rsquo;/g, "'").replace(/&quot;|&ldquo;|&rdquo;/g, '"').replace(/\s+/g, ' ').trim();

/**
 * ECB press conference page (HTML): the introductory statement runs up to the Q&A anchor (id="qa");
 * after it, questions are the bold paragraphs and the answers are the other paragraphs.
 */
export function splitEcbPresser(html: string): PresserSplit {
  const qa = html.search(/id=["']qa["']/);
  if (qa < 0) return { prepared: '', answers: '', questions: 0 };
  const start = Math.max(0, html.indexOf('Jump to the transcript'));
  const paras = (s: string) => [...s.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map(m => m[1]);
  const prepared = paras(html.slice(start, qa)).map(stripTags).filter(p => p && !/^\*\s*\*\s*\*$/.test(p)).join(' ');
  const end = html.search(/Related topics|class=["']related/i);
  const after = paras(html.slice(qa, end > qa ? end : undefined));
  const isQuestion = (p: string) => /^\s*<strong>[\s\S]*<\/strong>\s*$/i.test(p);
  return {
    prepared,
    answers: after.filter(p => !isQuestion(p)).map(stripTags).filter(Boolean).join(' '),
    questions: after.filter(isQuestion).length,
  };
}

export interface PresserScores {
  prepared: ChunkScore;
  answers: ChunkScore;
  /** answers − prepared: > 0 means the chair sounded more hawkish off-script. */
  gap: number | null;
  questions: number;
}

export function scorePresser(split: PresserSplit): PresserScores {
  const prepared = scoreChunk(split.prepared), answers = scoreChunk(split.answers);
  return {
    prepared, answers, questions: split.questions,
    gap: prepared.score != null && answers.score != null ? Math.round((answers.score - prepared.score) * 1000) / 1000 : null,
  };
}

// ── 7. Beige Book ──

/** District pages of a Beige Book edition, and which Reserve Bank each belongs to. */
export const BEIGE_BOOK_DISTRICTS: { slug: string; bank: string }[] = [
  { slug: 'boston', bank: 'Boston' }, { slug: 'new-york', bank: 'New York' }, { slug: 'philadelphia', bank: 'Philadelphia' },
  { slug: 'cleveland', bank: 'Cleveland' }, { slug: 'richmond', bank: 'Richmond' }, { slug: 'atlanta', bank: 'Atlanta' },
  { slug: 'chicago', bank: 'Chicago' }, { slug: 'st-louis', bank: 'St. Louis' }, { slug: 'minneapolis', bank: 'Minneapolis' },
  { slug: 'kansas-city', bank: 'Kansas City' }, { slug: 'dallas', bank: 'Dallas' }, { slug: 'san-francisco', bank: 'San Francisco' },
];

export const beigeBookUrl = (yyyymm: string, slug?: string) =>
  `https://www.federalreserve.gov/monetarypolicy/beigebook${yyyymm}${slug ? `-${slug}` : ''}.htm`;

/** The report text of a Beige Book district page: the article body, without the page furniture. */
export function beigeBookText(html: string): string {
  const i = html.search(/id=["']article["']/);
  if (i < 0) return '';
  let body = html.slice(html.indexOf('>', i) + 1);
  const end = body.search(/class=["']lastUpdate|id=["']lastUpdate|Back to Top|Last Update:|<footer/i);
  if (end > 0) body = body.slice(0, end);
  body = body.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '');
  return stripTags(body).replace(/^Federal Reserve Bank of (?:New York|San Francisco|Kansas City|St\. Louis|[A-Z][a-z]+)\s*/, '').trim();
}
