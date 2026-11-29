import { describe, it, expect } from 'vitest';
import { currentMembers, fomcVoterBanks, isFomcVoter, speakerOf, mentions, COMMITTEE_ROSTER } from '@/data/committee-roster';
const D = '2026-11-29';
describe('roster', () => {
  it('sizes', () => {
    expect(currentMembers('FED', D).filter(m => m.body === 'fed-board').length).toBe(7);
    expect(currentMembers('FED', D).filter(m => m.body === 'fed-bank').length).toBe(12);
    expect(currentMembers('ECB', D).filter(m => m.body === 'ecb-board').length).toBe(6);
    expect(currentMembers('ECB', D).filter(m => m.body === 'ecb-ncb').length).toBe(21);
  });
  it('rotation', () => {
    expect(fomcVoterBanks(2026)).toEqual(['New York', 'Philadelphia', 'Cleveland', 'Dallas', 'Minneapolis']);
    const voters = currentMembers('FED', D).filter(m => isFomcVoter(m, 2026));
    expect(voters.length).toBe(12);
  });
  it('departures take effect on their date', () => {
    expect(currentMembers('ECB', '2027-01-04').filter(m => m.body === 'ecb-board').map(m => m.name)).not.toContain('Isabel Schnabel');
    expect(currentMembers('ECB', '2027-02-07').map(m => m.name)).not.toContain('Christine Lagarde');
    expect(currentMembers('ECB', '2027-02-06').map(m => m.name)).toContain('Christine Lagarde');
  });
  it('attribution', () => {
    expect(speakerOf('Jerome H. Powell: Economic outlook', 'FED', '2026-08-01')?.role).toBe('Governor');
    expect(speakerOf('Villeroy de Galhau: inflation', 'ECB', '2026-03-01')?.name).toBe('François Villeroy de Galhau');
    expect(speakerOf('Villeroy de Galhau: inflation', 'ECB', '2026-07-01')).toBeNull();
    expect(mentions(COMMITTEE_ROSTER.find(m => m.name === 'Philip Lane')!, 'A plane crash')).toBe(false);
    expect(speakerOf('Boris Vujčić: euro outlook', 'ECB', '2025-05-01')?.name).toBe('Boris Vujčić');
  });
});

describe('ECB Executive Board terms (backend backfill list vs roster)', () => {
  it('every Executive Board term in the backfill list matches a roster entry with the same dates', async () => {
    const { ECB_EXECUTIVE_BOARD } = await import('../../supabase/functions/_shared/ecb-history');
    const board = COMMITTEE_ROSTER.filter(m => m.bank === 'ECB' && m.body === 'ecb-board');
    for (const t of ECB_EXECUTIVE_BOARD) {
      const r = board.find(m => m.name === t.name && m.since === t.since);
      expect(r, t.name).toBeTruthy();
      expect(r!.until ?? null, t.name).toBe(t.until ?? null);
    }
    expect(board.length).toBe(ECB_EXECUTIVE_BOARD.length);
  });

  it('Panetta is a Board member before Nov 2023 and Bank of Italy governor after', () => {
    expect(speakerOf('Fabio Panetta: The present and future of money', 'ECB', '2021-12-10')?.institution).toBe('European Central Bank');
    expect(speakerOf('Fabio Panetta: Opening remarks', 'ECB', '2024-03-01')?.institution).toBe("Banca d'Italia");
  });
});

describe('Fed Board history', () => {
  it('attributes backfilled speeches to the governor serving then', () => {
    expect(speakerOf('Yellen, The Economic Outlook', 'FED', '2017-06-01')?.name).toBe('Janet Yellen');
    expect(speakerOf('Clarida, Monetary Policy Strategy', 'FED', '2019-11-14')?.role).toBe('Vice Chair');
    expect(speakerOf('Clarida, Monetary Policy Strategy', 'FED', '2023-01-01')).toBeNull();
  });
  it('a 2019 committee has the 2019 Board, not today\'s', () => {
    const board2019 = currentMembers('FED', '2019-06-01').filter(m => m.body === 'fed-board').map(m => m.name).sort();
    expect(board2019).toEqual(['Jerome Powell', 'Lael Brainard', 'Michelle Bowman', 'Randal Quarles', 'Richard Clarida'].sort());
  });
});
