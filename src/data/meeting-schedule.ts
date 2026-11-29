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
  { id: 'fed-2026-12-09', bank: 'FED', date: '2026-12-09', label: 'FOMC Dec 2026', decision: null },
  { id: 'ecb-2026-12-17', bank: 'ECB', date: '2026-12-17', label: 'ECB Dec 2026', decision: null },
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

export function isMeetingPast(meeting: CentralBankMeeting, now = new Date()): boolean {
  const daysSinceMeeting = (now.getTime() - new Date(`${meeting.date}T12:00:00`).getTime()) / (1000 * 60 * 60 * 24);
  return meeting.decision !== null || daysSinceMeeting >= 5;
}

export function getUpcomingMeetings(now = new Date()): CentralBankMeeting[] {
  return CENTRAL_BANK_MEETINGS.filter(meeting => !isMeetingPast(meeting, now));
}