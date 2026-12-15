// ─────────────────────────────────────────────────────────────────────────────
// Modes sentiment-analysis knows. A request with no mode (or 'scrape') runs the scrape; any other
// mode it does not know is refused. Before this, an unknown mode fell through to a full scrape: an
// Admin button for a mode not yet deployed ran the old scrape instead (it re-blended data releases).
// tests/modes_test.ts checks this list against the modes the handler dispatches.
// ─────────────────────────────────────────────────────────────────────────────

export const KNOWN_MODES = [
  'scrape',
  'repair-transcripts', 'text-signals-access', 'scoring-status', 'rescore-frozen', 'resolve-remarks',
  'probe-member-sources', 'fed-speeches-report', 'bundesbank-check', 'text-signals', 'rebuild-dissents',
  'recalibrate-history', 'backfill-ecb-history', 'backfill-fed-history', 'restore-stat-levels', 'backfill-fred', 'backfill-eurostat', 'redate-fomc-minutes',
  'backfill-bis-history', 'backfill-fraser-history', 'record-edge-calls', 'retag-relevance', 'fix-misfiled', 'backfill-sep-history',
] as const;

/** null when the request may proceed; otherwise the error to return. */
export function unknownModeError(mode: unknown): string | null {
  if (mode === undefined || mode === null || mode === '') return null;
  if (typeof mode === 'string' && (KNOWN_MODES as readonly string[]).includes(mode)) return null;
  return `unknown mode "${String(mode)}": not run (a scrape runs only without a mode). If an Admin button sent it, the deployed function may be older than the app: redeploy the edge functions.`;
}
