import { describe, it, expect } from 'vitest';
import { speechShifts, isPolicySpeech, policyShare } from '@/lib/speech-shifts';
import type { Item } from '@/lib/edge-signals';

// a policy speech as stored: Layer-1 relevance and the frozen scorer's sentence counts
const speech = (title: string, date: string, score: number, opts: { relevance?: string; policy?: number; total?: number } = {}): Item => ({
  bank: 'ECB', source: 'ECB Press', item_date: date, title, is_statistical: false, net_score: score,
  policy_dimensions: { relevance: opts.relevance ?? 'policy', scoring_audit: { frozen: { n_sentences: opts.total ?? 40,
    dimension_n: { policy_stance: opts.policy ?? 15, inflation_persistence: 10, growth_labor_drag: 5 },
    evidence: { hawkish: [`hawkish line of ${title}`], dovish: [`dovish line of ${title}`] } } } },
} as unknown as Item);

const month = (k: number) => `2026-${String(k).padStart(2, '0')}`;
// Lane: ten steady speeches (+0.20 ± 0.05), then a jump to −0.40; colleagues steady around +0.20
const base: Item[] = [
  ...Array.from({ length: 10 }, (_, k) => speech(`Philip R. Lane: Speech ${k}`, `${month(k + 1)}-10`, 0.2 + (k % 2 ? 0.05 : -0.05))),
  ...Array.from({ length: 10 }, (_, k) => speech(`Isabel Schnabel: Speech ${k}`, `${month(k + 1)}-15`, 0.2 + (k % 3) * 0.03)),
  ...Array.from({ length: 10 }, (_, k) => speech(`Christine Lagarde: Speech ${k}`, `${month(k + 1)}-20`, 0.15 + (k % 2) * 0.04)),
  ...Array.from({ length: 10 }, (_, k) => speech(`Piero Cipollone: Speech ${k}`, `${month(k + 1)}-25`, 0.18 - (k % 2) * 0.04)),
];

describe('speech shifts (computed, no AI)', () => {
  it('flags a member’s speech far outside their usual change, and apart from colleagues', () => {
    const r = speechShifts([...base, speech('Philip R. Lane: A dovish turn', '2026-11-05', -0.4)], 'ECB', '2026-11-30');
    const shift = r.shifts.find(s => s.kind === 'shift');
    expect(shift?.member).toBe('Philip Lane');
    expect(shift?.earlier?.date).toBe('2026-10-10');
    expect(shift!.ratio).toBeGreaterThan(3);
    expect(shift?.later.sentence).toBe('dovish line of Philip R. Lane: A dovish turn');
    expect(r.shifts.some(s => s.kind === 'apart' && s.member === 'Philip Lane')).toBe(true);
  });

  it('does not flag changes within the member’s usual range', () => {
    const r = speechShifts([...base, speech('Philip R. Lane: Steady', '2026-11-05', 0.27)], 'ECB', '2026-11-30');
    expect(r.shifts).toEqual([]);
  });

  it('leaves out structural speeches: macro-adjacent, or mostly not about policy or inflation', () => {
    const macro = speech('Philip R. Lane: Made in Europe', '2026-11-05', -0.4, { relevance: 'macro-adjacent' });
    const thin = speech('Philip R. Lane: Industrial policy', '2026-11-06', -0.4, { policy: 1, total: 60 });   // (1 + 10) / 60 < 25%
    expect(isPolicySpeech(macro)).toBe(false);
    expect(policyShare(thin)).toBeCloseTo(11 / 60, 5);
    expect(isPolicySpeech(thin)).toBe(false);
    expect(speechShifts([...base, macro, thin], 'ECB', '2026-11-30').shifts).toEqual([]);
  });
});
