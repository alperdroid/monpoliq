import { describe, it, expect } from 'vitest';
import { linkItemsToMeeting, toneIntoMeeting } from '@/lib/meeting-links';

const it_ = (date: string, title: string, net_score = 0.2, source = 'Fed Speech') => ({ bank: 'FED', item_date: date, title, net_score, is_statistical: false, source });
const items = [
  it_('2026-07-29', 'FOMC Statement — 07/29/2026', 0.5, 'FOMC Statement'),   // previous meeting
  it_('2026-08-05', 'Cook, Outlook'),
  it_('2026-09-03', 'Waller, The Economic Outlook', 0.44),
  it_('2026-09-16', 'Federal Reserve issues FOMC statement', 0.78, 'FOMC Statement'),
  it_('2026-09-16', 'FOMC Press Conference Transcript — 09/16/2026', 0.32, 'FOMC Press Conf'),
  it_('2026-09-16', 'FOMC Minutes — 09/16/2026', 0.75, 'FOMC Minutes'),       // released Oct 7: not the decision day
  it_('2026-09-18', 'Bowman, Stress Testing'),                                 // after the decision
  it_('2026-10-07', 'FOMC Minutes — 09/16/2026', 0.75, 'FOMC Minutes'),
];

describe('meeting links', () => {
  it('keeps the run-up and the decision-day releases, nothing after the decision and no minutes', () => {
    const { runUp, decisionDay } = linkItemsToMeeting(items, 'FED', '2026-09-16', '2026-07-29');
    expect(runUp.map(i => i.item_date)).toEqual(['2026-08-05', '2026-09-03']);
    expect(decisionDay.map(i => i.source)).toEqual(['FOMC Statement', 'FOMC Press Conf']);
  });

  it('reads the tone into the meeting from the days before the decision only', () => {
    const t = toneIntoMeeting(items, '2026-09-16', 30);
    expect(t.map(p => p.date)).toEqual(['09-03']);
    expect(t[0].tone).toBe(0.44);
  });
});
