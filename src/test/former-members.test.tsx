import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { CommunicationHistoryItem } from '@/lib/api/sentiment';

const item = (bank: 'FED' | 'ECB', item_date: string, title: string, net_score: number): CommunicationHistoryItem =>
  ({ bank, item_date, title, net_score, source: 'Member Speech (BIS)', label: net_score > 0 ? 'hawkish' : 'dovish' });

const HISTORY = [
  item('ECB', '2016-03-10', 'Draghi: Introductory statement', -0.4),
  item('ECB', '2017-09-01', 'Draghi: Monetary policy', -0.2),
  item('ECB', '2017-05-02', 'Philip R Lane: Brexit and the euro area', 0.1),
  item('ECB', '2021-05-02', 'Lane: The euro area outlook', 0.1),          // Lane at the ECB today: current, not former
  item('FED', '2016-06-01', 'John C Williams: The outlook', 0.3),         // San Francisco seat (former)
  item('FED', '2019-06-01', 'John C Williams: The outlook', 0.3),         // New York seat (current)
  item('FED', '2016-06-01', 'Yellen, Economic Outlook', 0),
];

vi.mock('@/lib/api/sentiment', () => ({ getCommunicationHistory: () => Promise.resolve(HISTORY) }));

import { FormerMembers, deriveFormerSpeakers } from '@/components/speakers/FormerMembers';

describe('former members since 2015', () => {
  it('groups each communication under the seat held on its date', () => {
    const rows = deriveFormerSpeakers(HISTORY);
    const by = (name: string, inst?: string) => rows.find(r => r.member.name === name && (!inst || r.member.institution === inst));
    expect(by('Mario Draghi')?.count).toBe(2);
    expect(by('Mario Draghi')?.average_tone).toBe(-0.3);
    expect(by('Philip Lane', 'Central Bank of Ireland')?.count).toBe(1);
    expect(by('Philip Lane', 'European Central Bank')).toBeUndefined();
    expect(by('John Williams', 'Federal Reserve Bank of San Francisco')?.count).toBe(1);
    expect(by('John Williams', 'Federal Reserve Bank of New York')).toBeUndefined();
    expect(by('Janet Yellen')).toMatchObject({ count: 1, scored: 0 });
  });

  it('loads the history only when opened and filters by bank', async () => {
    render(<QueryClientProvider client={new QueryClient()}><FormerMembers bankFilter="ECB" searchQuery="" /></QueryClientProvider>);
    expect(screen.queryByText('Mario Draghi')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show former members' }));
    expect(await screen.findByText('Mario Draghi')).toBeTruthy();
    expect(screen.getByText('Central Bank of Ireland · Nov 2015 – Jun 2019')).toBeTruthy();
    expect(screen.queryByText('Janet Yellen')).toBeNull();
  });
});
