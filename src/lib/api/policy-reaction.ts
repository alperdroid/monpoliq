// Empirical Policy Corner: each bank's reaction function, re-estimated by the policy-reaction edge function from
// published data (supabase/functions/_shared/reaction-function.ts). Shapes mirror ReactionResult there.

export interface RuleRecord {
  oneMonth: { rmse: number; rmseNoChange: number; r2VsNoChange: number; n: number; from: string };
  sixMonth: { moves: number; ruleRight: number; marketRight: number; n: number; from: string | null };
}

export interface ReactionResult {
  bank: 'FED' | 'ECB';
  /** Month of the latest reading (YYYY-MM). */
  as_of: string;
  actual_rate: number;
  /** Where the rule settles for today's inflation and slack; null when the fit has no steady state. */
  desired_rate: number | null;
  gap_bp: number | null;
  next_month_rate: number;
  at_floor: boolean;
  rule: { smoothing: number; neutral_rate: number | null; inflation_response: number | null; slack_response: number | null; n: number; from: string; to: string };
  /** 90% ranges (Newey–West, delta method). */
  ranges: { desired: [number, number] | null; inflation: [number, number] | null; slack: [number, number] | null };
  /** The policy rate lies outside the rule-implied rate's 90% range. */
  gap_clear: boolean;
  inputs: { inflation_gap: number; slack: number; market_spread: number | null };
  contributions: { neutral: number | null; inflation: number | null; slack: number | null };
  labels: { rate: string; inflation: string; slack: string; market: string };
  record: RuleRecord;
}

export interface PolicyReactionResponse {
  fed: ReactionResult | null;
  ecb: ReactionResult | null;
  errors?: { fed: string | null; ecb: string | null };
  method?: string;
  generated_at: string;
  /** Present on a response from the old (pre-Dec 2026) deployment, which this page no longer reads. */
  error?: string;
}

export async function fetchPolicyReaction(): Promise<PolicyReactionResponse> {
  const projectId = import.meta.env.VITE_SUPABASE_PROJECT_ID;
  const anonKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  const resp = await fetch(`https://${projectId}.supabase.co/functions/v1/policy-reaction`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${anonKey}`, apikey: anonKey, 'Content-Type': 'application/json' },
  });
  if (!resp.ok) throw new Error(`Policy reaction fetch failed: ${await resp.text()}`);
  const data = await resp.json();
  // an older deployment answered with another shape (implied_rate, regime probabilities; or no ranges)
  const r = data?.fed ?? data?.ecb;
  if (r && !('desired_rate' in r && 'ranges' in r)) throw new Error('The deployed policy-reaction function is older than this page: redeploy the edge functions.');
  return data as PolicyReactionResponse;
}
