import { describe, expect, it } from 'vitest';
import { capSpeakerWeights, MAX_SPEAKER_SHARE, type WeightableItem } from '@/lib/scoring-weights';

const speech = (title: string, date = '2016-05-10'): WeightableItem => ({
  bank: 'FED', source: 'Fed Speech', item_date: date, title, is_statistical: false, net_score: 0.3,
});

// One heavy speaker against nine others of weight 1: the cap scales a capped speaker down to 10%.
function share(title: string): number {
  const items = [speech(title), ...Array.from({ length: 9 }, (_, i) => speech(`Member${String.fromCharCode(97 + i)}, Remarks ${i}`))];
  const w = capSpeakerWeights(items, [9, ...Array(9).fill(1)]);
  return w[0] / w.reduce((s, v) => s + v, 0);
}

describe('speaker cap exemption for chairs since 2015', () => {
  it('exempts the chairs and vice chairs of the history', () => {
    for (const t of ['Yellen, The Economic Outlook', 'Draghi: Monetary policy: past, present and future',
      'Fischer, Monetary Policy Lift-off', 'Clarida, Data Dependence', 'Constâncio: Challenges for the euro area',
      'Mario Draghi: Introductory remarks', 'Powell, Opening Remarks']) {
      expect(share(t)).toBeCloseTo(0.5, 5);
    }
  });

  it('still caps an ordinary member', () => {
    expect(share('Brainard, The Economic Outlook')).toBeLessThanOrEqual(MAX_SPEAKER_SHARE + 0.02);
    expect(share('Weidmann: Monetary policy in the euro area')).toBeLessThanOrEqual(MAX_SPEAKER_SHARE + 0.02);
  });
});
