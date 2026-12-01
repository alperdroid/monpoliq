import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { speakerOf } from '@/data/committee-roster';
import { votersOf } from '@/lib/edge-signals';

// The FRASER index (supabase/functions/_shared/fraser_index.json) lists presidents' speeches in their voting years.
// Each must be attributed by the roster to that president, at their bank, as a voter on the day: otherwise the
// backfilled speech would be stored but never reach the voter map or the voters' median.
const index = JSON.parse(readFileSync('supabase/functions/_shared/fraser_index.json', 'utf8')) as {
  items: { president: string; bank: string; date: string; title: string }[];
};

describe('FRASER index against the roster', () => {
  it('has speeches', () => {
    expect(index.items.length).toBeGreaterThan(200);
  });

  it('attributes every speech to its president, at their bank, as a voter on the day', () => {
    const wrong: string[] = [];
    for (const it of index.items) {
      const title = `${it.president}: ${it.title}`;
      const m = speakerOf(title, 'FED', it.date);
      const voters = votersOf('FED', it.date);
      if (!m || m.fedBank !== it.bank || !voters.includes(m)) wrong.push(`${it.date} ${title} → ${m?.name ?? 'nobody'} (${m?.fedBank ?? '—'})`);
    }
    expect(wrong).toEqual([]);
  });

  it('gives Williams to San Francisco before June 2018 and New York after', () => {
    expect(speakerOf('John C. Williams: Outlook', 'FED', '2018-03-01')?.fedBank).toBe('San Francisco');
    expect(speakerOf('John C. Williams: Outlook', 'FED', '2018-09-01')?.fedBank).toBe('New York');
  });
});
