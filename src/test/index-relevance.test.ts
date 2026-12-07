import { describe, expect, it } from 'vitest';
import { publishedIndex, countsInIndex, commsWindow, type WeightableItem } from '@/lib/scoring-weights';
import { publishedIndex as backendIndex } from '../../supabase/functions/_shared/scoring-weights';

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
