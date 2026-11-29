import { describe, it, expect } from 'vitest';
import { parseTreasuryCsv, parseEcbCsv } from './market-history-client';

describe('market-history-client parsers', () => {
  it('reads the 2-year column of the Treasury CSV, ISO dates, oldest first', () => {
    const csv = 'Date,"1 Mo","1.5 Month","2 Mo","1 Yr","2 Yr","10 Yr"\n'
      + '11/27/2026,4.27,4.28,4.30,4.61,4.69,4.94\n'
      + '11/25/2026,4.27,4.27,4.30,4.56,4.61,4.85\n'
      + '11/24/2026,4.27,4.27,4.30,4.56,N/A,4.85\n';
    expect(parseTreasuryCsv(csv)).toEqual([
      { date: '2026-11-25', value: 4.61 },
      { date: '2026-11-27', value: 4.69 },
    ]);
  });

  it('reads another tenor by its column name', () => {
    const csv = 'Date,"3 Mo","6 Mo","2 Yr"\n11/27/2026,4.30,4.33,4.69\n';
    expect(parseTreasuryCsv(csv, '6 Mo')).toEqual([{ date: '2026-11-27', value: 4.33 }]);
  });

  it('returns nothing when the column is missing', () => {
    expect(parseTreasuryCsv('Date,"10 Yr"\n11/27/2026,4.94')).toEqual([]);
  });

  it('reads ECB csvdata by header name', () => {
    const csv = 'KEY,FREQ,TIME_PERIOD,OBS_VALUE\nYC.B.U2,B,2026-11-26,2.41\nYC.B.U2,B,2026-11-25,2.39\nYC.B.U2,B,2026-11-24,\n';
    expect(parseEcbCsv(csv)).toEqual([
      { date: '2026-11-25', value: 2.39 },
      { date: '2026-11-26', value: 2.41 },
    ]);
  });
});
