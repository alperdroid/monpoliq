import { describe, expect, it } from 'vitest';
import { speakerOf, currentMembers } from '@/data/committee-roster';

// Acting governors with the governor's powers sat on the Governing Council; the roster dates who counts when.
describe('roster: acting governors and start dates', () => {
  it('Sharon Donnery counts as the Central Bank of Ireland governor in summer 2019 only', () => {
    expect(speakerOf('Sharon Donnery: Weathering storms - Brexit, overheating pressures, and global factors', 'ECB', '2019-07-22')?.role).toBe('Acting Governor');
    expect(speakerOf('Sharon Donnery: Remarks', 'ECB', '2019-10-01')).toBeNull();
  });
  it('Margarita Delgado (no vote at the ECB while acting) is not a member', () => {
    expect(speakerOf("Margarita Delgado: Productivity, the labour market and Spain's (non-)convergence with the euro area", 'ECB', '2024-07-05')).toBeNull();
  });
  it('member lists follow the start dates: the Irish and Spanish seats in the vacancies', () => {
    const ie2019 = currentMembers('ECB', '2019-08-15').filter(m => m.institution === 'Central Bank of Ireland').map(m => m.name);
    expect(ie2019).toEqual(['Sharon Donnery']);
    const es2024 = currentMembers('ECB', '2024-07-01').filter(m => m.institution === 'Banco de España').map(m => m.name);
    expect(es2024).toEqual([]);
    expect(currentMembers('ECB', '2024-10-01').filter(m => m.institution === 'Banco de España').map(m => m.name)).toEqual(['José Luis Escrivá']);
  });
});
