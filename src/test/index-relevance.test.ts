import { describe, expect, it } from 'vitest';
import {
  publishedIndex, countsInIndex, commsWindow, documentWeight, titleNamesMacroSubject, TITLE_MACRO, TITLE_POLICY, TITLE_OPERATIONAL, SEP_WEIGHT,
  type WeightableItem,
} from '@/lib/scoring-weights';
import { publishedIndex as backendIndex, documentWeight as backendDocWeight } from '../../supabase/functions/_shared/scoring-weights';
import { MACRO_ADJACENT, POLICY, OPERATIONAL, titleNamesMacroSubject as backendTitleRule } from '../../supabase/functions/_shared/relevance-filter';

// Macro-adjacent communications are left out of the published index (owner, Dec 2026), in both copies of the code,
// whether the tag comes inside policy_dimensions (browser) or as its own selected column (backend reads).
const now = new Date('2026-11-20T12:00:00Z');
const speech = (date: string, score: number, title: string, extra: Partial<WeightableItem> = {}): WeightableItem => ({
  bank: 'ECB', source: 'ECB Speech', item_date: date, title, is_statistical: false, net_score: score, ...extra,
});
const policy = [
  speech('2026-11-10', 0.3, 'Philip R. Lane: The monetary policy outlook', { policy_dimensions: { relevance: 'policy' } }),
  speech('2026-11-12', 0.2, 'Isabel Schnabel: Monetary policy and inflation', { policy_dimensions: { relevance: 'policy' } }),
];
const structural = speech('2026-11-13', -0.6, 'Isabel Schnabel: Made in Europe', { policy_dimensions: { relevance: 'macro-adjacent' } });

describe('index leaves macro-adjacent communications out', () => {
  it('a macro-adjacent speech does not move the index', () => {
    const without = publishedIndex(policy, 'ECB', now), withIt = publishedIndex([...policy, structural], 'ECB', now);
    expect(withIt.avg).toBe(without.avg);
    expect(withIt.text.n).toBe(without.text.n);
    expect(commsWindow([...policy, structural], 'ECB', 45, now)).toHaveLength(2);
  });
  it('reads the tag from policy_dimensions or a relevance column', () => {
    expect(countsInIndex(structural)).toBe(false);
    expect(countsInIndex(speech('2026-11-13', -0.6, 'x', { relevance: 'macro-adjacent' }))).toBe(false);
    expect(countsInIndex(policy[0])).toBe(true);
    expect(countsInIndex(speech('2026-11-13', 0.1, 'untagged'))).toBe(true);
  });
  it('the ECB blog (staff, not rate-setters) does not count', () => {
    const blog = { ...speech('2026-11-14', 0.8, 'Demand or supply-driven? How firms view inflation'), source: 'ECB Blog', policy_dimensions: { relevance: 'policy' } };
    expect(countsInIndex(blog)).toBe(false);
    expect(publishedIndex([...policy, blog], 'ECB', now).avg).toBe(publishedIndex(policy, 'ECB', now).avg);
    expect(backendIndex([...policy, blog], 'ECB', now).text.n).toBe(2);
  });
  it('the backend computes the same index', () => {
    const col = { ...structural, policy_dimensions: null, relevance: 'macro-adjacent' };
    expect(backendIndex([...policy, col], 'ECB', now).avg).toBe(publishedIndex([...policy, structural], 'ECB', now).avg);
    expect(backendIndex([...policy, col], 'ECB', now).text.n).toBe(2);
  });
});

// Title rule T2 (owner, Dec 2026): a title on financial stability, credit, fiscal policy, debt, trade … with no policy
// subject leaves the index, whatever the body says and whatever Layer 1's tag.
describe('title rule T2', () => {
  const fed = (date: string, score: number, title: string, extra: Partial<WeightableItem> = {}): WeightableItem => ({
    bank: 'FED', source: 'Fed Speech', item_date: date, title, is_statistical: false, net_score: score, policy_dimensions: { relevance: 'policy' }, ...extra,
  });
  const fedNow = new Date('2026-12-15T12:00:00Z');
  const cook = fed('2026-12-11', -0.294, 'Cook, Continuous Improvement in Financial Stability Analysis');
  const base = [fed('2026-12-02', 0.3, 'Waller, The Economic Outlook and Monetary Policy'), fed('2026-12-05', 0.2, 'Jefferson, Inflation and the Labor Market')];
  it('uses the same patterns as Layer 1 (relevance-filter.ts)', () => {
    expect(TITLE_MACRO.source).toBe(MACRO_ADJACENT[0].source);
    expect(TITLE_POLICY.map(r => r.source)).toEqual(POLICY.map(r => r.source));
    expect(TITLE_OPERATIONAL.map(r => r.source)).toEqual(OPERATIONAL.map(r => r.source));
  });
  it('reads the title without its speaker; a policy word keeps it in', () => {
    const cases: [string, boolean][] = [
      ['Cook, Continuous Improvement in Financial Stability Analysis', true],
      ['Luis de Guindos: Presentation of the Financial Stability Review', true],
      ['Christine Lagarde: Fiscal policy and public debt in the euro area', true],
      ['Philip R. Lane: Inflation and financial stability', false],
      ['Isabel Schnabel: Monetary policy and trade fragmentation', false],
      ['Barr, Supervision and Regulation of Credit', false],
      ['Waller, The Economic Outlook and Monetary Policy', false],
      ['Isabel Schnabel: Made in Europe', false],
    ];
    for (const [t, out] of cases) {
      expect(titleNamesMacroSubject(t), t).toBe(out);
      expect(backendTitleRule(t), t).toBe(out);
    }
  });
  it('leaves such a speech out of the index in both copies; data releases are not touched', () => {
    expect(countsInIndex(cook)).toBe(false);
    expect(publishedIndex([...base, cook], 'FED', fedNow).avg).toBe(publishedIndex(base, 'FED', fedNow).avg);
    expect(backendIndex([...base, cook], 'FED', fedNow).avg).toBe(publishedIndex(base, 'FED', fedNow).avg);
    expect(countsInIndex({ ...cook, title: 'Consumer Credit', source: 'FRED', is_statistical: true })).toBe(true);
  });
});

// The SEP counts as two statements (owner, Dec 2026), in both copies.
describe('SEP weight', () => {
  it('is twice a statement', () => {
    expect(SEP_WEIGHT).toBe(2);
    expect(documentWeight('FOMC SEP', 'FOMC Summary of Economic Projections — 12/09/2026')).toBe(2 * documentWeight('FOMC Statement', 'FOMC Statement — 12/09/2026'));
    expect(backendDocWeight('FOMC SEP', 'FOMC Summary of Economic Projections — 12/09/2026')).toBe(2);
    expect(documentWeight('Fed Speech', 'Waller, The Economic Outlook')).toBe(0.4);
  });
  it('counts like two copies of itself in the index, in both copies of the code', () => {
    const fedNow = new Date('2026-12-15T12:00:00Z');
    const stmt: WeightableItem = { bank: 'FED', source: 'FOMC Statement', item_date: '2026-12-09', title: 'FOMC Statement — 12/09/2026', is_statistical: false, net_score: 0.1 };
    const sep: WeightableItem = { bank: 'FED', source: 'FOMC SEP', item_date: '2026-12-09', title: 'FOMC Summary of Economic Projections — 12/09/2026', is_statistical: false, net_score: 0.5 };
    const asTwo = publishedIndex([stmt, { ...sep, source: 'FOMC Statement', title: 'a' }, { ...sep, source: 'FOMC Statement', title: 'b' }], 'FED', fedNow).avg;
    expect(publishedIndex([stmt, sep], 'FED', fedNow).avg).toBe(asTwo);
    expect(backendIndex([stmt, sep], 'FED', fedNow).avg).toBe(asTwo);
  });
});
