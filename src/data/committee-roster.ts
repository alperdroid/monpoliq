// ─────────────────────────────────────────────────────────────────────────────
// Rate-setting committees: FOMC (Board of Governors + Reserve Bank presidents) and the ECB
// Governing Council (Executive Board + euro-area NCB governors). One roster for the Committee
// and Speakers pages and the speaker analytics.
//
// VERIFIED AS OF 2026-12-01. Update it when a member changes (and FED_SPEECH_SOURCES /
// BUNDESBANK_PRESIDENT on the backend). Departed members stay listed with `until` so their past
// communications are still attributed; they are not shown as current members.
// ─────────────────────────────────────────────────────────────────────────────

export const ROSTER_VERIFIED = '2026-12-01';

export type Body = 'fed-board' | 'fed-bank' | 'ecb-board' | 'ecb-ncb';

export interface RosterMember {
  name: string;
  /** Lower-case words that identify the member in a title (matched as whole words). */
  patterns: string[];
  bank: 'FED' | 'ECB';
  body: Body;
  role: string;
  institution: string;
  /** Reserve Bank city, for the FOMC voting rotation. */
  fedBank?: string;
  /** On the committee since (YYYY-MM-DD, or YYYY-MM when the day is not published); shown as the term start. */
  since?: string;
  /** End of the current term, when fixed (ECB Executive Board). */
  termEnd?: string;
  /** Left the committee on this date (exclusive): former member. */
  until?: string;
  note?: string;
}

export const COMMITTEE_ROSTER: RosterMember[] = [
  // ── Federal Reserve Board ──
  { name: 'Kevin Warsh', patterns: ['warsh'], bank: 'FED', body: 'fed-board', role: 'Chair', institution: 'Federal Reserve Board', since: '2026-05-22' },
  { name: 'Philip Jefferson', patterns: ['jefferson'], bank: 'FED', body: 'fed-board', role: 'Vice Chair', institution: 'Federal Reserve Board', since: '2022-05-23' },
  { name: 'Michelle Bowman', patterns: ['bowman'], bank: 'FED', body: 'fed-board', role: 'Vice Chair for Supervision', institution: 'Federal Reserve Board', since: '2018-11-26' },
  { name: 'Christopher Waller', patterns: ['waller'], bank: 'FED', body: 'fed-board', role: 'Governor', institution: 'Federal Reserve Board', since: '2020-12-18' },
  { name: 'Lisa Cook', patterns: ['cook'], bank: 'FED', body: 'fed-board', role: 'Governor', institution: 'Federal Reserve Board', since: '2022-05-23',
    note: 'Serving while her challenge to removal proceeds (Supreme Court, 29 Jun 2026)' },
  { name: 'Michael Barr', patterns: ['barr'], bank: 'FED', body: 'fed-board', role: 'Governor', institution: 'Federal Reserve Board', since: '2022-07-19' },
  { name: 'Jerome Powell', patterns: ['powell'], bank: 'FED', body: 'fed-board', role: 'Governor', institution: 'Federal Reserve Board', since: '2012-05-25',
    note: 'Chair until 22 May 2026; remains a governor' },
  { name: 'Stephen Miran', patterns: ['miran'], bank: 'FED', body: 'fed-board', role: 'Governor', institution: 'Federal Reserve Board', since: '2025-09-16', until: '2026-05-22' },
  { name: 'Adriana Kugler', patterns: ['kugler'], bank: 'FED', body: 'fed-board', role: 'Governor', institution: 'Federal Reserve Board', since: '2023-09-13', until: '2025-08-08' },
  // former Board members, kept for attributing their past communications (backfilled Fed history)
  { name: 'Lael Brainard', patterns: ['brainard'], bank: 'FED', body: 'fed-board', role: 'Vice Chair', institution: 'Federal Reserve Board', since: '2014-06-16', until: '2023-02-18' },
  { name: 'Richard Clarida', patterns: ['clarida'], bank: 'FED', body: 'fed-board', role: 'Vice Chair', institution: 'Federal Reserve Board', since: '2018-09-17', until: '2022-01-14' },
  { name: 'Randal Quarles', patterns: ['quarles'], bank: 'FED', body: 'fed-board', role: 'Vice Chair for Supervision', institution: 'Federal Reserve Board', since: '2017-10-13', until: '2021-12-25' },
  { name: 'Janet Yellen', patterns: ['yellen'], bank: 'FED', body: 'fed-board', role: 'Chair', institution: 'Federal Reserve Board', since: '2010-10-04', until: '2018-02-03' },
  { name: 'Stanley Fischer', patterns: ['fischer'], bank: 'FED', body: 'fed-board', role: 'Vice Chair', institution: 'Federal Reserve Board', since: '2014-05-28', until: '2017-10-13' },
  { name: 'Daniel Tarullo', patterns: ['tarullo'], bank: 'FED', body: 'fed-board', role: 'Governor', institution: 'Federal Reserve Board', since: '2009-01-28', until: '2017-04-05' },

  // ── Reserve Bank presidents ──
  // Williams led the San Francisco Fed before New York: listed first so his earlier speeches go there
  { name: 'John Williams', patterns: ['williams'], bank: 'FED', body: 'fed-bank', fedBank: 'San Francisco', role: 'President', institution: 'Federal Reserve Bank of San Francisco', since: '2011-03-01', until: '2018-06-18' },
  { name: 'John Williams', patterns: ['williams'], bank: 'FED', body: 'fed-bank', fedBank: 'New York', role: 'President (FOMC Vice Chair)', institution: 'Federal Reserve Bank of New York', since: '2018-06-18',
    note: 'President of the San Francisco Fed 2011–2018' },
  { name: 'Susan Collins', patterns: ['collins'], bank: 'FED', body: 'fed-bank', fedBank: 'Boston', role: 'President', institution: 'Federal Reserve Bank of Boston', since: '2022-07-01' },
  { name: 'Anna Paulson', patterns: ['paulson'], bank: 'FED', body: 'fed-bank', fedBank: 'Philadelphia', role: 'President', institution: 'Federal Reserve Bank of Philadelphia', since: '2025-07-01' },
  { name: 'Beth Hammack', patterns: ['hammack'], bank: 'FED', body: 'fed-bank', fedBank: 'Cleveland', role: 'President', institution: 'Federal Reserve Bank of Cleveland', since: '2024-08-21' },
  { name: 'Thomas Barkin', patterns: ['barkin'], bank: 'FED', body: 'fed-bank', fedBank: 'Richmond', role: 'President', institution: 'Federal Reserve Bank of Richmond', since: '2018-01-01' },
  { name: 'Cheryl Venable', patterns: ['venable'], bank: 'FED', body: 'fed-bank', fedBank: 'Atlanta', role: 'Interim President', institution: 'Federal Reserve Bank of Atlanta', since: '2026-03-01',
    note: 'Interim after Raphael Bostic retired; search for a permanent president under way' },
  { name: 'William Dudley', patterns: ['dudley'], bank: 'FED', body: 'fed-bank', fedBank: 'New York', role: 'President (FOMC Vice Chair)', institution: 'Federal Reserve Bank of New York', since: '2009-01-27', until: '2018-06-18' },
  { name: 'Raphael Bostic', patterns: ['bostic'], bank: 'FED', body: 'fed-bank', fedBank: 'Atlanta', role: 'President', institution: 'Federal Reserve Bank of Atlanta', since: '2017-06-05', until: '2026-03-01' },
  // former presidents (2017 on), for their FRASER speeches in voting years (backfill-fraser-history); terms checked Dec 2026
  { name: 'Eric Rosengren', patterns: ['rosengren'], bank: 'FED', body: 'fed-bank', fedBank: 'Boston', role: 'President', institution: 'Federal Reserve Bank of Boston', since: '2007-07-23', until: '2021-10-01' },
  { name: 'Patrick Harker', patterns: ['harker'], bank: 'FED', body: 'fed-bank', fedBank: 'Philadelphia', role: 'President', institution: 'Federal Reserve Bank of Philadelphia', since: '2015-07-01', until: '2025-07-01' },
  { name: 'Loretta Mester', patterns: ['mester'], bank: 'FED', body: 'fed-bank', fedBank: 'Cleveland', role: 'President', institution: 'Federal Reserve Bank of Cleveland', since: '2014-06-01', until: '2024-07-01' },
  { name: 'Jeffrey Lacker', patterns: ['lacker'], bank: 'FED', body: 'fed-bank', fedBank: 'Richmond', role: 'President', institution: 'Federal Reserve Bank of Richmond', since: '2004-08-01', until: '2017-04-05' },
  { name: 'Dennis Lockhart', patterns: ['lockhart'], bank: 'FED', body: 'fed-bank', fedBank: 'Atlanta', role: 'President', institution: 'Federal Reserve Bank of Atlanta', since: '2007-03-01', until: '2017-03-01' },
  { name: 'Charles Evans', patterns: ['charles l. evans', 'charles evans'], bank: 'FED', body: 'fed-bank', fedBank: 'Chicago', role: 'President', institution: 'Federal Reserve Bank of Chicago', since: '2007-09-01', until: '2023-01-09' },
  { name: 'James Bullard', patterns: ['bullard'], bank: 'FED', body: 'fed-bank', fedBank: 'St. Louis', role: 'President', institution: 'Federal Reserve Bank of St. Louis', since: '2008-04-01', until: '2023-07-14' },
  { name: 'Esther George', patterns: ['esther l. george', 'esther george'], bank: 'FED', body: 'fed-bank', fedBank: 'Kansas City', role: 'President', institution: 'Federal Reserve Bank of Kansas City', since: '2011-10-01', until: '2023-02-01' },
  { name: 'Robert Kaplan', patterns: ['kaplan'], bank: 'FED', body: 'fed-bank', fedBank: 'Dallas', role: 'President', institution: 'Federal Reserve Bank of Dallas', since: '2015-09-08', until: '2021-10-09' },
  { name: 'Austan Goolsbee', patterns: ['goolsbee'], bank: 'FED', body: 'fed-bank', fedBank: 'Chicago', role: 'President', institution: 'Federal Reserve Bank of Chicago', since: '2023-01-09' },
  { name: 'Alberto Musalem', patterns: ['musalem'], bank: 'FED', body: 'fed-bank', fedBank: 'St. Louis', role: 'President', institution: 'Federal Reserve Bank of St. Louis', since: '2024-04-02' },
  { name: 'Neel Kashkari', patterns: ['kashkari'], bank: 'FED', body: 'fed-bank', fedBank: 'Minneapolis', role: 'President', institution: 'Federal Reserve Bank of Minneapolis', since: '2016-01-01' },
  { name: 'Jeffrey Schmid', patterns: ['schmid'], bank: 'FED', body: 'fed-bank', fedBank: 'Kansas City', role: 'President', institution: 'Federal Reserve Bank of Kansas City', since: '2023-08-21' },
  { name: 'Lorie Logan', patterns: ['logan'], bank: 'FED', body: 'fed-bank', fedBank: 'Dallas', role: 'President', institution: 'Federal Reserve Bank of Dallas', since: '2022-08-22' },
  { name: 'Mary Daly', patterns: ['daly'], bank: 'FED', body: 'fed-bank', fedBank: 'San Francisco', role: 'President', institution: 'Federal Reserve Bank of San Francisco', since: '2018-10-01' },

  // ── ECB Executive Board ──
  { name: 'Christine Lagarde', patterns: ['lagarde'], bank: 'ECB', body: 'ecb-board', role: 'President', institution: 'European Central Bank', since: '2019-11-01', termEnd: '2027-10-31',
    until: '2027-02-07',
    note: 'Leaving on 7 Feb 2027 (announced 29 Oct 2026); EU leaders back Pablo Hernández de Cos to succeed her, appointment pending' },
  // Governor of the Croatian National Bank, on the Governing Council from Croatia's euro entry until he joined the Board
  { name: 'Boris Vujčić', patterns: ['vujčić', 'vujcic'], bank: 'ECB', body: 'ecb-ncb', role: 'Governor', institution: 'Croatian National Bank', since: '2023-01-01', until: '2026-06-01' },
  { name: 'Boris Vujčić', patterns: ['vujčić', 'vujcic'], bank: 'ECB', body: 'ecb-board', role: 'Vice-President', institution: 'European Central Bank', since: '2026-06-01', termEnd: '2034-05-31',
    note: 'Governor of the Croatian National Bank until May 2026' },
  // Lane governed the Central Bank of Ireland before joining the Board: listed first so his earlier speeches go there
  { name: 'Philip Lane', patterns: ['lane'], bank: 'ECB', body: 'ecb-ncb', role: 'Governor', institution: 'Central Bank of Ireland', since: '2015-11-26', until: '2019-06-01' },
  { name: 'Philip Lane', patterns: ['lane'], bank: 'ECB', body: 'ecb-board', role: 'Chief Economist', institution: 'European Central Bank', since: '2019-06-01', termEnd: '2027-05-31' },
  { name: 'Isabel Schnabel', patterns: ['schnabel'], bank: 'ECB', body: 'ecb-board', role: 'Executive Board Member', institution: 'European Central Bank', since: '2020-01-01', termEnd: '2027-12-31',
    until: '2027-01-03', note: 'Leaving on 3 Jan 2027 for a senior IMF role (announced 24 Sep 2026)' },
  { name: 'Piero Cipollone', patterns: ['cipollone'], bank: 'ECB', body: 'ecb-board', role: 'Executive Board Member', institution: 'European Central Bank', since: '2023-11-01', termEnd: '2031-10-31' },
  { name: 'Frank Elderson', patterns: ['elderson'], bank: 'ECB', body: 'ecb-board', role: 'Executive Board Member', institution: 'European Central Bank', since: '2020-12-15', termEnd: '2026-12-14' },
  { name: 'Luis de Guindos', patterns: ['guindos'], bank: 'ECB', body: 'ecb-board', role: 'Vice-President', institution: 'European Central Bank', since: '2018-06-01', until: '2026-06-01' },
  // former Executive Board members, kept for attributing their past communications (backfilled ECB history)
  { name: 'Fabio Panetta', patterns: ['panetta'], bank: 'ECB', body: 'ecb-board', role: 'Executive Board Member', institution: 'European Central Bank', since: '2020-01-01', until: '2023-11-01',
    note: "Governor of the Banca d'Italia from 1 Nov 2023" },
  { name: 'Mario Draghi', patterns: ['draghi'], bank: 'ECB', body: 'ecb-board', role: 'President', institution: 'European Central Bank', since: '2011-11-01', until: '2019-11-01' },
  { name: 'Vítor Constâncio', patterns: ['constâncio', 'constancio'], bank: 'ECB', body: 'ecb-board', role: 'Vice-President', institution: 'European Central Bank', since: '2010-06-01', until: '2018-06-01' },
  { name: 'Peter Praet', patterns: ['praet'], bank: 'ECB', body: 'ecb-board', role: 'Chief Economist', institution: 'European Central Bank', since: '2011-06-01', until: '2019-06-01' },
  { name: 'Benoît Cœuré', patterns: ['cœuré', 'coeuré', 'coeure'], bank: 'ECB', body: 'ecb-board', role: 'Executive Board Member', institution: 'European Central Bank', since: '2012-01-01', until: '2020-01-01' },
  { name: 'Yves Mersch', patterns: ['mersch'], bank: 'ECB', body: 'ecb-board', role: 'Executive Board Member', institution: 'European Central Bank', since: '2012-12-15', until: '2020-12-15' },
  { name: 'Sabine Lautenschläger', patterns: ['lautenschläger', 'lautenschlaeger'], bank: 'ECB', body: 'ecb-board', role: 'Executive Board Member', institution: 'European Central Bank', since: '2014-01-27', until: '2019-11-01' },

  // ── Euro-area national central bank governors (21 countries) ──
  { name: 'Martin Kocher', patterns: ['kocher'], bank: 'ECB', body: 'ecb-ncb', role: 'Governor', institution: 'Oesterreichische Nationalbank', since: '2025-09-01' },
  { name: 'Pierre Wunsch', patterns: ['wunsch'], bank: 'ECB', body: 'ecb-ncb', role: 'Governor', institution: 'National Bank of Belgium', since: '2019-01-01' },
  { name: 'Dimitar Radev', patterns: ['radev'], bank: 'ECB', body: 'ecb-ncb', role: 'Governor', institution: 'Bulgarian National Bank', since: '2026-01-01', note: 'On the Governing Council since Bulgaria joined the euro (Jan 2026)' },
  { name: 'Ante Žigman', patterns: ['žigman', 'zigman'], bank: 'ECB', body: 'ecb-ncb', role: 'Governor', institution: 'Croatian National Bank', since: '2026-06' },
  { name: 'Christodoulos Patsalides', patterns: ['patsalides'], bank: 'ECB', body: 'ecb-ncb', role: 'Governor', institution: 'Central Bank of Cyprus', since: '2024-04-11' },
  { name: 'Ülo Kaasik', patterns: ['kaasik'], bank: 'ECB', body: 'ecb-ncb', role: 'Governor', institution: 'Eesti Pank', since: '2026-06-07' },
  { name: 'Olli Rehn', patterns: ['rehn'], bank: 'ECB', body: 'ecb-ncb', role: 'Governor', institution: 'Bank of Finland', since: '2018-07-12' },
  { name: 'Emmanuel Moulin', patterns: ['moulin'], bank: 'ECB', body: 'ecb-ncb', role: 'Governor', institution: 'Banque de France', since: '2026-06-02' },
  { name: 'Joachim Nagel', patterns: ['nagel'], bank: 'ECB', body: 'ecb-ncb', role: 'President', institution: 'Deutsche Bundesbank', since: '2022-01-01' },
  { name: 'Yannis Stournaras', patterns: ['stournaras'], bank: 'ECB', body: 'ecb-ncb', role: 'Governor', institution: 'Bank of Greece', note: 'Third term from June 2026' },
  { name: 'Gabriel Makhlouf', patterns: ['makhlouf'], bank: 'ECB', body: 'ecb-ncb', role: 'Governor', institution: 'Central Bank of Ireland', since: '2019-09-01', note: 'Second term from Sep 2026' },
  { name: 'Fabio Panetta', patterns: ['panetta'], bank: 'ECB', body: 'ecb-ncb', role: 'Governor', institution: "Banca d'Italia", since: '2023-11-01' },
  { name: 'Mārtiņš Kazāks', patterns: ['kazāks', 'kazaks'], bank: 'ECB', body: 'ecb-ncb', role: 'Governor', institution: 'Latvijas Banka' },
  { name: 'Gediminas Šimkus', patterns: ['šimkus', 'simkus'], bank: 'ECB', body: 'ecb-ncb', role: 'Chairman of the Board', institution: 'Bank of Lithuania', note: 'Second term from Apr 2026' },
  { name: 'Gaston Reinesch', patterns: ['reinesch'], bank: 'ECB', body: 'ecb-ncb', role: 'Governor', institution: 'Banque centrale du Luxembourg' },
  { name: 'Alexander Demarco', patterns: ['demarco'], bank: 'ECB', body: 'ecb-ncb', role: 'Governor', institution: 'Central Bank of Malta', since: '2026-01-01' },
  { name: 'Olaf Sleijpen', patterns: ['sleijpen'], bank: 'ECB', body: 'ecb-ncb', role: 'President', institution: 'De Nederlandsche Bank', since: '2025-07-01' },
  { name: 'Álvaro Santos Pereira', patterns: ['santos pereira'], bank: 'ECB', body: 'ecb-ncb', role: 'Governor', institution: 'Banco de Portugal', since: '2025-10-06' },
  { name: 'Peter Kažimír', patterns: ['kažimír', 'kazimir'], bank: 'ECB', body: 'ecb-ncb', role: 'Governor', institution: 'Národná banka Slovenska', since: '2019-06-01' },
  { name: 'Primož Dolenc', patterns: ['dolenc'], bank: 'ECB', body: 'ecb-ncb', role: 'Governor', institution: 'Banka Slovenije', since: '2026-03-01' },
  { name: 'José Luis Escrivá', patterns: ['escrivá', 'escriva'], bank: 'ECB', body: 'ecb-ncb', role: 'Governor', institution: 'Banco de España', since: '2024-09-06' },

  // former governors, kept for attributing their past communications
  { name: 'François Villeroy de Galhau', patterns: ['villeroy'], bank: 'ECB', body: 'ecb-ncb', role: 'Governor', institution: 'Banque de France', until: '2026-06-02' },
  { name: 'Madis Müller', patterns: ['müller', 'muller'], bank: 'ECB', body: 'ecb-ncb', role: 'Governor', institution: 'Eesti Pank', until: '2026-06-07' },
  { name: 'Boštjan Vasle', patterns: ['vasle'], bank: 'ECB', body: 'ecb-ncb', role: 'Governor', institution: 'Banka Slovenije', until: '2026-03-01' },
  { name: 'Klaas Knot', patterns: ['knot'], bank: 'ECB', body: 'ecb-ncb', role: 'President', institution: 'De Nederlandsche Bank', until: '2025-07-01' },
  { name: 'Mário Centeno', patterns: ['centeno'], bank: 'ECB', body: 'ecb-ncb', role: 'Governor', institution: 'Banco de Portugal', since: '2020-07-20', until: '2025-10-06' },
  { name: 'Robert Holzmann', patterns: ['holzmann'], bank: 'ECB', body: 'ecb-ncb', role: 'Governor', institution: 'Oesterreichische Nationalbank', since: '2019-09-01', until: '2025-09-01' },
  // earlier governors (2017 on), from the BIS speeches archive (backfill-bis-history); dates checked Dec 2026
  { name: 'Jens Weidmann', patterns: ['weidmann'], bank: 'ECB', body: 'ecb-ncb', role: 'President', institution: 'Deutsche Bundesbank', since: '2011-05-01', until: '2022-01-01' },
  { name: 'Ignazio Visco', patterns: ['visco'], bank: 'ECB', body: 'ecb-ncb', role: 'Governor', institution: "Banca d'Italia", since: '2011-11-01', until: '2023-11-01' },
  { name: 'Pablo Hernández de Cos', patterns: ['hernández de cos', 'hernandez de cos'], bank: 'ECB', body: 'ecb-ncb', role: 'Governor', institution: 'Banco de España', since: '2018-06-11', until: '2024-06-11' },
  // acting governors who held the governor's powers sat on the Governing Council (Central Bank of Ireland, between Lane and
  // Makhlouf). Margarita Delgado, acting for the Banco de España from 11 Jun to 6 Sep 2024, had no vote at the ECB: not listed
  // (NON_VOTING_ACTING in supabase/functions/_shared/member-sources.ts). Dates checked Dec 2026.
  { name: 'Sharon Donnery', patterns: ['donnery'], bank: 'ECB', body: 'ecb-ncb', role: 'Acting Governor', institution: 'Central Bank of Ireland', since: '2019-06-01', until: '2019-09-01',
    note: 'Deputy Governor; acting Governor with the Governor’s powers between Philip Lane and Gabriel Makhlouf' },
  { name: 'Luis María Linde', patterns: ['linde'], bank: 'ECB', body: 'ecb-ncb', role: 'Governor', institution: 'Banco de España', since: '2012-06-11', until: '2018-06-11' },
  { name: 'Carlos Costa', patterns: ['silva costa', 'carlos costa'], bank: 'ECB', body: 'ecb-ncb', role: 'Governor', institution: 'Banco de Portugal', since: '2010-06-07', until: '2020-07-20' },
  { name: 'Erkki Liikanen', patterns: ['liikanen'], bank: 'ECB', body: 'ecb-ncb', role: 'Governor', institution: 'Bank of Finland', since: '2004-07-12', until: '2018-07-12' },
  { name: 'Jan Smets', patterns: ['jan smets'], bank: 'ECB', body: 'ecb-ncb', role: 'Governor', institution: 'National Bank of Belgium', since: '2015-03-11', until: '2019-01-01' },
  { name: 'Jozef Makúch', patterns: ['makúch', 'makuch'], bank: 'ECB', body: 'ecb-ncb', role: 'Governor', institution: 'Národná banka Slovenska', since: '2010-01-12', until: '2019-06-01' },
  { name: 'Vitas Vasiliauskas', patterns: ['vasiliauskas'], bank: 'ECB', body: 'ecb-ncb', role: 'Chairman of the Board', institution: 'Bank of Lithuania', since: '2015-01-01', until: '2021-04-08',
    note: 'Chairman since 2011; on the Governing Council from Lithuania\'s euro entry' },
  { name: 'Constantinos Herodotou', patterns: ['herodotou'], bank: 'ECB', body: 'ecb-ncb', role: 'Governor', institution: 'Central Bank of Cyprus', since: '2019-04-11', until: '2024-04-11' },
  { name: 'Mario Vella', patterns: ['mario vella'], bank: 'ECB', body: 'ecb-ncb', role: 'Governor', institution: 'Central Bank of Malta', since: '2016-07-01', until: '2021-01-01' },
  { name: 'Edward Scicluna', patterns: ['scicluna'], bank: 'ECB', body: 'ecb-ncb', role: 'Governor', institution: 'Central Bank of Malta', since: '2021-01-01', until: '2026-01-01' },
];

/** The five largest euro-area economies share 4 votes (group 1); the other 16 governors share 11 (group 2). */
export const ECB_VOTING_GROUP_1 = ['Deutsche Bundesbank', 'Banque de France', "Banca d'Italia", 'Banco de España', 'De Nederlandsche Bank'];

export function isCurrent(m: RosterMember, date = new Date().toISOString().slice(0, 10)): boolean {
  return !m.until || date < m.until;
}

/** Members on the committee on `date` (default today): joined by then and not yet left. */
export const currentMembers = (bank?: 'FED' | 'ECB', date = new Date().toISOString().slice(0, 10)) =>
  COMMITTEE_ROSTER.filter(m => isCurrent(m, date) && (!m.since || m.since <= date) && (!bank || m.bank === bank));

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const wordRe = new Map<string, RegExp>();
const wordOf = (p: string) => {
  let re = wordRe.get(p);
  if (!re) { re = new RegExp(`(^|[^\\p{L}])${esc(p)}($|[^\\p{L}])`, 'u'); wordRe.set(p, re); }
  return re;
};

/** Whole-word match of the member's patterns in a title ("Lane" matches "Philip Lane:", not "plane"). */
export function mentions(m: RosterMember, title: string): boolean {
  const t = (title || '').toLowerCase();
  return m.patterns.some(p => wordOf(p).test(t));
}

/** The member a communication dated `date` belongs to: departed members only before they left. */
export function speakerOf(title: string, bank: string, date: string): RosterMember | null {
  return COMMITTEE_ROSTER.find(m => m.bank === bank && isCurrent(m, date) && mentions(m, title)) ?? null;
}

// ── FOMC voting rotation (mirrors fomcVoterBanks in supabase/functions/_shared/fed-speeches.ts) ──
// New York votes every year; the other eleven banks rotate in four groups, one voter per group per year.
const ROTATION: { anchor: number; banks: string[] }[] = [
  { anchor: 2025, banks: ['Boston', 'Philadelphia', 'Richmond'] },
  { anchor: 2026, banks: ['Cleveland', 'Chicago'] },
  { anchor: 2025, banks: ['St. Louis', 'Dallas', 'Atlanta'] },
  { anchor: 2025, banks: ['Kansas City', 'Minneapolis', 'San Francisco'] },
];

export function fomcVoterBanks(year: number): string[] {
  return ['New York', ...ROTATION.map(g => g.banks[((year - g.anchor) % g.banks.length + g.banks.length) % g.banks.length])];
}

/** Whether the member votes on the FOMC in `year`: Board members and New York always, others by rotation. */
export function isFomcVoter(m: RosterMember, year: number): boolean {
  if (m.bank !== 'FED') return false;
  if (m.body === 'fed-board') return true;
  return !!m.fedBank && fomcVoterBanks(year).includes(m.fedBank);
}
