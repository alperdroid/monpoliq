import { describe, it, expect } from 'vitest';
import { currentMembers, formerMembers, fomcVoterBanks, isFomcVoter, servedOn, speakerOf, mentions, COMMITTEE_ROSTER } from '@/data/committee-roster';
describe('roster', () => {
  it('sizes', () => {
    expect(currentMembers('FED').filter(m => m.body === 'fed-board').length).toBe(7);
    expect(currentMembers('FED').filter(m => m.body === 'fed-bank').length).toBe(12);
    expect(currentMembers('ECB').filter(m => m.body === 'ecb-board').length).toBe(6);
    expect(currentMembers('ECB').filter(m => m.body === 'ecb-ncb').length).toBe(21);
  });
  it('rotation', () => {
    expect(fomcVoterBanks(2026)).toEqual(['New York', 'Philadelphia', 'Cleveland', 'Dallas', 'Minneapolis']);
    const voters = currentMembers('FED').filter(m => isFomcVoter(m, 2026));
    expect(voters.length).toBe(12);
  });
  it('attribution', () => {
    expect(speakerOf('Jerome H. Powell: Economic outlook', 'FED', '2026-08-01')?.role).toBe('Governor');
    expect(speakerOf('Villeroy de Galhau: inflation', 'ECB', '2026-03-01')?.name).toBe('François Villeroy de Galhau');
    expect(speakerOf('Villeroy de Galhau: inflation', 'ECB', '2026-07-01')).toBeNull();
    expect(mentions(COMMITTEE_ROSTER.find(m => m.name === 'Philip Lane')!, 'A plane crash')).toBe(false);
    expect(speakerOf('Boris Vujčić: euro outlook', 'ECB', '2025-05-01')?.name).toBe('Boris Vujčić');
  });
});

describe('roster history since 2015', () => {
  const seat = (title: string, bank: 'FED' | 'ECB', date: string) => speakerOf(title, bank, date);

  it('attributes a communication to the seat held on its date', () => {
    expect(seat('John C Williams: The outlook', 'FED', '2016-05-01')?.fedBank).toBe('San Francisco');
    expect(seat('John C Williams: The outlook', 'FED', '2019-05-01')?.fedBank).toBe('New York');
    expect(seat('Philip R Lane: Brexit', 'ECB', '2017-03-01')?.institution).toBe('Central Bank of Ireland');
    expect(seat('Lane: The euro area outlook', 'ECB', '2020-03-01')?.institution).toBe('European Central Bank');
    expect(seat('Fabio Panetta: Digital euro', 'ECB', '2021-03-01')?.body).toBe('ecb-board');
    expect(seat('Fabio Panetta: Inflation', 'ECB', '2024-03-01')?.institution).toBe("Banca d'Italia");
    expect(seat('Boris Vujčić: euro outlook', 'ECB', '2025-05-01')?.institution).toBe('Croatian National Bank');
    expect(seat('Boris Vujčić: euro outlook', 'ECB', '2022-05-01')).toBeNull();          // before Croatia's euro entry
    expect(seat('Yellen, The Economic Outlook', 'FED', '2016-12-01')?.role).toBe('Chair');
    expect(seat('Brainard, Navigating', 'FED', '2020-01-01')?.role).toBe('Governor');
    expect(seat('Brainard, Navigating', 'FED', '2022-10-01')?.role).toBe('Vice Chair');
    expect(seat('Draghi: Monetary policy', 'ECB', '2016-02-01')?.name).toBe('Mario Draghi');
    expect(seat('Draghi: Monetary policy', 'ECB', '2020-02-01')).toBeNull();
    expect(seat('Jens Weidmann: Inflation', 'ECB', '2018-02-01')?.institution).toBe('Deutsche Bundesbank');
    expect(seat('Primož Dolenc: Outlook', 'ECB', '2025-06-01')?.role).toBe('Acting Governor');
    expect(seat('Boštjan Vasle: Outlook', 'ECB', '2025-06-01')).toBeNull();
  });

  it('matches multi-word patterns only as whole names', () => {
    expect(seat('Esther L George: Monetary policy', 'FED', '2019-05-01')?.name).toBe('Esther George');
    expect(seat('Remarks at George Mason University', 'FED', '2019-05-01')).toBeNull();
    expect(seat('Richard W Fisher: Lift-off', 'FED', '2015-02-01')?.fedBank).toBe('Dallas');
  });

  it('has dated, non-overlapping seats', () => {
    for (const m of COMMITTEE_ROSTER) {
      if (m.since && m.until) expect(m.since < m.until, m.name).toBe(true);
      if (m.body === 'fed-bank') expect(m.fedBank, m.name).toBeTruthy();
    }
    // one president per Reserve Bank and one governor per national central bank on any day since 2015
    for (let y = 2015; y <= 2026; y++) for (const md of ['01-15', '04-15', '07-15', '10-15']) {
      const day = `${y}-${md}`;
      const held = new Map<string, string>();
      for (const m of COMMITTEE_ROSTER.filter(m => (m.body === 'fed-bank' || m.body === 'ecb-ncb') && servedOn(m, day))) {
        const key = m.fedBank ?? m.institution;
        expect(held.has(key), `${key} on ${day}: ${held.get(key)} and ${m.name}`).toBe(false);
        held.set(key, m.name);
      }
    }
  });

  it('lists former members since 2015, newest departures first', () => {
    const former = formerMembers();
    expect(former.some(m => m.name === 'Mario Draghi')).toBe(true);
    expect(former.some(m => m.name === 'Janet Yellen')).toBe(true);
    expect(former.every(m => (m.until as string) > '2015-01-01')).toBe(true);
    expect(former.map(m => m.until)).toEqual([...former.map(m => m.until)].sort().reverse());
    expect(formerMembers('FED').every(m => m.bank === 'FED')).toBe(true);
  });
});
