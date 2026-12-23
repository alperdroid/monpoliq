export type CentralBank = 'FED' | 'ECB';

export interface CentralBankMeeting {
  id: string;
  bank: CentralBank;
  date: string;
  label: string;
  decision: string | null;
  /** Realized policy action in basis points (+ hike, − cut, 0 hold). Undefined = not yet decided. */
  bps?: number;
}

export const CENTRAL_BANK_MEETINGS = ([
  { id: 'ecb-2025-03-06', bank: 'ECB', date: '2025-03-06', label: 'ECB Mar 2025 — Cut to 2.50%', decision: 'Cut — Deposit Facility Rate to 2.50%', bps: -25 },
  { id: 'fed-2025-03-19', bank: 'FED', date: '2025-03-19', label: 'FOMC Mar 2025 — Hold at 4.25–4.50%', decision: 'Hold — Fed Funds Rate at 4.25–4.50%', bps: 0 },
  { id: 'ecb-2025-04-17', bank: 'ECB', date: '2025-04-17', label: 'ECB Apr 2025 — Cut to 2.25%', decision: 'Cut — Deposit Facility Rate to 2.25%', bps: -25 },
  { id: 'fed-2025-05-07', bank: 'FED', date: '2025-05-07', label: 'FOMC May 2025 — Hold at 4.25–4.50%', decision: 'Hold — Fed Funds Rate at 4.25–4.50%', bps: 0 },
  { id: 'ecb-2025-06-05', bank: 'ECB', date: '2025-06-05', label: 'ECB Jun 2025 — Cut to 2.00%', decision: 'Cut — Deposit Facility Rate to 2.00%', bps: -25 },
  { id: 'fed-2025-06-18', bank: 'FED', date: '2025-06-18', label: 'FOMC Jun 2025 — Hold at 4.25–4.50%', decision: 'Hold — Fed Funds Rate at 4.25–4.50%', bps: 0 },
  { id: 'ecb-2025-07-24', bank: 'ECB', date: '2025-07-24', label: 'ECB Jul 2025 — Hold at 2.00%', decision: 'Hold — Deposit Facility Rate at 2.00%', bps: 0 },
  { id: 'fed-2025-07-30', bank: 'FED', date: '2025-07-30', label: 'FOMC Jul 2025 — Hold at 4.25–4.50%', decision: 'Hold — Fed Funds Rate at 4.25–4.50%', bps: 0 },
  { id: 'ecb-2025-09-11', bank: 'ECB', date: '2025-09-11', label: 'ECB Sep 2025 — Hold at 2.00%', decision: 'Hold — Deposit Facility Rate at 2.00%', bps: 0 },
  { id: 'fed-2025-09-17', bank: 'FED', date: '2025-09-17', label: 'FOMC Sep 2025 — Cut to 4.00–4.25%', decision: 'Cut 25bps — Fed Funds Rate to 4.00–4.25%', bps: -25 },
  { id: 'fed-2025-10-29', bank: 'FED', date: '2025-10-29', label: 'FOMC Oct 2025 — Cut to 3.75–4.00%', decision: 'Cut 25bps — Fed Funds Rate to 3.75–4.00%', bps: -25 },
  { id: 'ecb-2025-10-30', bank: 'ECB', date: '2025-10-30', label: 'ECB Oct 2025 — Hold at 2.00%', decision: 'Hold — Deposit Facility Rate at 2.00%', bps: 0 },
  { id: 'fed-2025-12-10', bank: 'FED', date: '2025-12-10', label: 'FOMC Dec 2025 — Cut to 3.50–3.75%', decision: 'Cut 25bps — Fed Funds Rate to 3.50–3.75%', bps: -25 },
  { id: 'ecb-2025-12-18', bank: 'ECB', date: '2025-12-18', label: 'ECB Dec 2025 — Hold at 2.00%', decision: 'Hold — Deposit Facility Rate at 2.00%', bps: 0 },
  { id: 'fed-2026-01-28', bank: 'FED', date: '2026-01-28', label: 'FOMC Jan 2026 — Hold at 3.50–3.75%', decision: 'Hold — Fed Funds Rate at 3.50–3.75%', bps: 0 },
  { id: 'ecb-2026-02-05', bank: 'ECB', date: '2026-02-05', label: 'ECB Feb 2026 — Hold at 2.00%', decision: 'Hold — Deposit Facility Rate at 2.00%', bps: 0 },
  { id: 'fed-2026-03-18', bank: 'FED', date: '2026-03-18', label: 'FOMC Mar 2026 — Hold at 3.50–3.75%', decision: 'Hold — Fed Funds Rate at 3.50–3.75%', bps: 0 },
  { id: 'ecb-2026-03-19', bank: 'ECB', date: '2026-03-19', label: 'ECB Mar 2026 — Hold at 2.00%', decision: 'Hold — Deposit Facility Rate at 2.00%', bps: 0 },
  { id: 'fed-2026-04-29', bank: 'FED', date: '2026-04-29', label: 'FOMC Apr 2026 — Hold at 3.50–3.75%', decision: 'Hold — Fed Funds Rate at 3.50–3.75%', bps: 0 },
  { id: 'ecb-2026-04-30', bank: 'ECB', date: '2026-04-30', label: 'ECB Apr 2026 — Hold at 2.00%', decision: 'Hold — Deposit Facility Rate at 2.00%', bps: 0 },
  { id: 'ecb-2026-06-11', bank: 'ECB', date: '2026-06-11', label: 'ECB Jun 2026 — Hike to 2.25%', decision: 'Hike 25bps — Deposit Facility Rate to 2.25%', bps: 25 },
  { id: 'fed-2026-06-17', bank: 'FED', date: '2026-06-17', label: 'FOMC Jun 2026 — Hold at 3.50–3.75%', decision: 'Hold — Fed Funds Rate at 3.50–3.75%', bps: 0 },
  { id: 'ecb-2026-07-23', bank: 'ECB', date: '2026-07-23', label: 'ECB Jul 2026 — Hold at 2.25%', decision: 'Hold — Deposit Facility Rate at 2.25%', bps: 0 },
  { id: 'fed-2026-07-29', bank: 'FED', date: '2026-07-29', label: 'FOMC Jul 2026 — Hold at 3.50–3.75%', decision: 'Hold — Fed Funds Rate at 3.50–3.75%', bps: 0 },
  { id: 'ecb-2026-09-10', bank: 'ECB', date: '2026-09-10', label: 'ECB Sep 2026 — Hike to 2.50%', decision: 'Hike 25bps — Deposit Facility Rate to 2.50%', bps: 25 },
  { id: 'fed-2026-09-16', bank: 'FED', date: '2026-09-16', label: 'FOMC Sep 2026 — Hike to 3.75–4.00%', decision: 'Hike 25bps — Fed Funds Rate to 3.75–4.00%', bps: 25 },
  { id: 'fed-2026-10-28', bank: 'FED', date: '2026-10-28', label: 'FOMC Oct 2026 — Hold at 3.75–4.00%', decision: 'Hold — Fed Funds Rate at 3.75–4.00%', bps: 0 },
  { id: 'ecb-2026-10-29', bank: 'ECB', date: '2026-10-29', label: 'ECB Oct 2026 — Hold at 2.50%', decision: 'Hold — Deposit Facility Rate at 2.50%', bps: 0 },
  { id: 'fed-2026-12-09', bank: 'FED', date: '2026-12-09', label: 'FOMC Dec 2026 — Hike to 4.00–4.25%', decision: 'Hike 25bps — Fed Funds Rate to 4.00–4.25%', bps: 25 },
  { id: 'ecb-2026-12-17', bank: 'ECB', date: '2026-12-17', label: 'ECB Dec 2026 — Hike to 2.75%', decision: 'Hike 25bps — Deposit Facility Rate to 2.75%', bps: 25 },
  // 2027 (official calendars; FOMC dates are tentative until confirmed at the preceding meeting)
  { id: 'fed-2027-01-27', bank: 'FED', date: '2027-01-27', label: 'FOMC Jan 2027', decision: null },
  { id: 'ecb-2027-02-04', bank: 'ECB', date: '2027-02-04', label: 'ECB Feb 2027', decision: null },
  { id: 'fed-2027-03-17', bank: 'FED', date: '2027-03-17', label: 'FOMC Mar 2027', decision: null },
  { id: 'ecb-2027-03-18', bank: 'ECB', date: '2027-03-18', label: 'ECB Mar 2027', decision: null },
  { id: 'fed-2027-04-28', bank: 'FED', date: '2027-04-28', label: 'FOMC Apr 2027', decision: null },
  { id: 'ecb-2027-04-29', bank: 'ECB', date: '2027-04-29', label: 'ECB Apr 2027', decision: null },
  { id: 'fed-2027-06-09', bank: 'FED', date: '2027-06-09', label: 'FOMC Jun 2027', decision: null },
  { id: 'ecb-2027-06-10', bank: 'ECB', date: '2027-06-10', label: 'ECB Jun 2027', decision: null },
  { id: 'ecb-2027-07-22', bank: 'ECB', date: '2027-07-22', label: 'ECB Jul 2027', decision: null },
  { id: 'fed-2027-07-28', bank: 'FED', date: '2027-07-28', label: 'FOMC Jul 2027', decision: null },
  { id: 'ecb-2027-09-09', bank: 'ECB', date: '2027-09-09', label: 'ECB Sep 2027', decision: null },
  { id: 'fed-2027-09-15', bank: 'FED', date: '2027-09-15', label: 'FOMC Sep 2027', decision: null },
  { id: 'fed-2027-10-27', bank: 'FED', date: '2027-10-27', label: 'FOMC Oct 2027', decision: null },
  { id: 'ecb-2027-10-28', bank: 'ECB', date: '2027-10-28', label: 'ECB Oct 2027', decision: null },
  { id: 'fed-2027-11-17', bank: 'FED', date: '2027-11-17', label: 'FOMC Nov 2027', decision: null },
  { id: 'ecb-2027-12-16', bank: 'ECB', date: '2027-12-16', label: 'ECB Dec 2027', decision: null },
] satisfies CentralBankMeeting[]).sort((a, b) => a.date.localeCompare(b.date) || a.bank.localeCompare(b.bank));

/**
 * Decisions before the calendar above (Fed upper bound, ECB deposit facility rate; bps).
 * Checked against the stored FOMC statements and ECB "Monetary policy decisions" (the decision reader's
 * direction on each); the Fed's 2020-03-03 inter-meeting cut has no stored statement. Used where history
 * matters: the rate-action input of the frozen edge models at past dates and the fitted decision model. Pages that list meetings
 * keep CENTRAL_BANK_MEETINGS.
 */
const HISTORY: Record<CentralBank, string> = {
  FED: `2017-02-01 0, 2017-03-15 25, 2017-05-03 0, 2017-06-14 25, 2017-07-26 0, 2017-09-20 0, 2017-11-01 0, 2017-12-13 25,
    2018-01-31 0, 2018-03-21 25, 2018-05-02 0, 2018-06-13 25, 2018-08-01 0, 2018-09-26 25, 2018-11-08 0, 2018-12-19 25,
    2019-01-30 0, 2019-03-20 0, 2019-05-01 0, 2019-06-19 0, 2019-07-31 -25, 2019-09-18 -25, 2019-10-30 -25, 2019-12-11 0,
    2020-01-29 0, 2020-03-03 -50, 2020-03-15 -100, 2020-04-29 0, 2020-06-10 0, 2020-07-29 0, 2020-09-16 0, 2020-11-05 0, 2020-12-16 0,
    2021-01-27 0, 2021-03-17 0, 2021-04-28 0, 2021-06-16 0, 2021-07-28 0, 2021-09-22 0, 2021-11-03 0, 2021-12-15 0,
    2022-01-26 0, 2022-03-16 25, 2022-05-04 50, 2022-06-15 75, 2022-07-27 75, 2022-09-21 75, 2022-11-02 75, 2022-12-14 50,
    2023-02-01 25, 2023-03-22 25, 2023-05-03 25, 2023-06-14 0, 2023-07-26 25, 2023-09-20 0, 2023-11-01 0, 2023-12-13 0,
    2024-01-31 0, 2024-03-20 0, 2024-05-01 0, 2024-06-12 0, 2024-07-31 0, 2024-09-18 -50, 2024-11-07 -25, 2024-12-18 -25,
    2025-01-29 0`,
  ECB: `2017-01-19 0, 2017-03-09 0, 2017-04-27 0, 2017-06-08 0, 2017-07-20 0, 2017-09-07 0, 2017-10-26 0, 2017-12-14 0,
    2018-01-25 0, 2018-03-08 0, 2018-04-26 0, 2018-06-14 0, 2018-07-26 0, 2018-09-13 0, 2018-10-25 0, 2018-12-13 0,
    2019-01-24 0, 2019-03-07 0, 2019-04-10 0, 2019-06-06 0, 2019-07-25 0, 2019-09-12 -10, 2019-10-24 0, 2019-12-12 0,
    2020-01-23 0, 2020-03-12 0, 2020-04-30 0, 2020-06-04 0, 2020-07-16 0, 2020-09-10 0, 2020-10-29 0, 2020-12-10 0,
    2021-01-21 0, 2021-03-11 0, 2021-04-22 0, 2021-06-10 0, 2021-07-22 0, 2021-09-09 0, 2021-10-28 0, 2021-12-16 0,
    2022-02-03 0, 2022-03-10 0, 2022-04-14 0, 2022-06-09 0, 2022-07-21 50, 2022-09-08 75, 2022-10-27 75, 2022-12-15 50,
    2023-02-02 50, 2023-03-16 50, 2023-05-04 25, 2023-06-15 25, 2023-07-27 25, 2023-09-14 25, 2023-10-26 0, 2023-12-14 0,
    2024-01-25 0, 2024-03-07 0, 2024-04-11 0, 2024-06-06 -25, 2024-07-18 0, 2024-09-12 -25, 2024-10-17 -25, 2024-12-12 -25,
    2025-01-30 -25`,
};

const actionWord = (bps: number) => (bps > 0 ? `Hike ${bps}bp` : bps < 0 ? `Cut ${-bps}bp` : 'Hold');

export const DECISION_HISTORY: CentralBankMeeting[] = (['FED', 'ECB'] as const).flatMap(bank =>
  HISTORY[bank].split(',').map(entry => {
    const [date, bps] = entry.trim().split(/\s+/);
    const name = bank === 'FED' ? 'FOMC' : 'ECB';
    return { id: `${bank.toLowerCase()}-${date}`, bank, date, label: `${name} ${date.slice(0, 7)} — ${actionWord(+bps)}`, decision: actionWord(+bps), bps: +bps };
  }));

/** Every meeting, history included, oldest first: what the anchor and the fitted model read. */
export const POLICY_CALENDAR: CentralBankMeeting[] = [...DECISION_HISTORY, ...CENTRAL_BANK_MEETINGS]
  .sort((a, b) => a.date.localeCompare(b.date) || a.bank.localeCompare(b.bank));

/** Policy rate before the first decision in POLICY_CALENDAR (Fed: upper bound of the target range; ECB: deposit rate). */
const RATE_AT_START: Record<CentralBank, number> = { FED: 0.75, ECB: -0.40 };

/** Policy rate after every decision dated on or before `date` (Fed: upper bound; ECB: deposit facility rate), %. */
export function policyRateOn(bank: CentralBank, date: string): number {
  const bps = POLICY_CALENDAR.filter(m => m.bank === bank && m.date <= date && typeof m.bps === 'number').reduce((s, m) => s + (m.bps as number), 0);
  return Math.round((RATE_AT_START[bank] + bps / 100) * 100) / 100;
}

export function isMeetingPast(meeting: CentralBankMeeting, now = new Date()): boolean {
  const daysSinceMeeting = (now.getTime() - new Date(`${meeting.date}T12:00:00`).getTime()) / (1000 * 60 * 60 * 24);
  return meeting.decision !== null || daysSinceMeeting >= 5;
}

export function getUpcomingMeetings(now = new Date()): CentralBankMeeting[] {
  return CENTRAL_BANK_MEETINGS.filter(meeting => !isMeetingPast(meeting, now));
}