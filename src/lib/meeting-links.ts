// ─────────────────────────────────────────────────────────────────────────────
// Communications linked to a policy meeting: what members said in the run-up (after the previous
// meeting, before the decision day) and what the bank released on the decision day itself
// (statement, press conference, projections). Nothing published after the decision, so a meeting
// page never mixes the reaction into the run-up. Minutes and accounts come weeks later and belong to
// the next cycle, even where an older row still carries the meeting date.
// ─────────────────────────────────────────────────────────────────────────────

export interface LinkableItem { bank: string; item_date: string; is_statistical: boolean; title: string; source?: string | null }

/** Minutes (Fed) or accounts (ECB) of a meeting: released weeks after it. */
export const isMeetingRecord = (i: { title: string; source?: string | null }) =>
  /minutes|monetary policy account/i.test(`${i.source ?? ''} ${i.title}`);

export function linkItemsToMeeting<T extends LinkableItem>(items: T[], bank: string, meetingDate: string, prevMeetingDate: string | null) {
  const start = prevMeetingDate || '0000-00-00';
  const comms = items.filter(i => i.bank === bank && !i.is_statistical);
  const runUp = comms.filter(i => i.item_date > start && i.item_date < meetingDate);
  const decisionDay = comms.filter(i => i.item_date === meetingDate && !isMeetingRecord(i));
  return { runUp, decisionDay };
}

/** Running average tone over the `days` before the decision day (the decision's own releases left out). */
export function toneIntoMeeting<T extends LinkableItem & { net_score: number }>(items: T[], meetingDate: string, days = 30) {
  const start = new Date(new Date(meetingDate + 'T00:00:00Z').getTime() - days * 86400000).toISOString().slice(0, 10);
  const relevant = items
    .filter(i => !i.is_statistical && Number.isFinite(i.net_score) && i.item_date >= start && i.item_date < meetingDate)
    .sort((a, b) => a.item_date.localeCompare(b.item_date));
  const byDate = new Map<string, number[]>();
  for (const i of relevant) byDate.set(i.item_date, [...(byDate.get(i.item_date) ?? []), i.net_score]);
  let sum = 0, n = 0;
  return [...byDate.entries()].map(([date, scores]) => {
    sum += scores.reduce((s, v) => s + v, 0);
    n += scores.length;
    return { date: date.slice(5), tone: Math.round((sum / n) * 1000) / 1000 };
  });
}
