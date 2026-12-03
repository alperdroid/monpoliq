// Taylor rule corner: what the standard published rules prescribe for each bank, computed by the taylor-rule edge
// function (supabase/functions/_shared/taylor-rules.ts). Shapes mirror TaylorResult there.
import { supabase } from '@/integrations/supabase/client';
import { functionError } from '@/lib/api/backend-modes';

export type RuleId = 'taylor' | 'balanced' | 'first_difference' | 'taylor_fixed';

export interface RuleRecord {
  fit: { n: number; mean_gap: number; rmse: number; from: string | null };
  direction: { moves: number; right: number; market_right: number; n: number; from: string | null };
}

export interface TaylorRuleReading {
  id: RuleId;
  name: string;
  formula: string;
  source: string;
  prescription: number | null;
  /** Prescription minus the policy rate, bp. */
  gap_bp: number | null;
  /** Since 2000, months off the lower bound: average and RMS of (rule − rate), percentage points. */
  fit: { n: number; mean_gap: number; rmse: number; from: string | null };
  /** 6-month moves of 25bp or more: called by the side of the rate the rule was on, and by market pricing. */
  direction: { moves: number; right: number; market_right: number; n: number; from: string | null };
  /** From 2016, on the months with a NY Fed vintage: as published then, and with today's estimates on the same months. */
  realtime: { published: RuleRecord; today: RuleRecord } | null;
  /** Lowest and highest prescription across the published r* estimates; null for rules without r*. */
  prescription_range: [number, number] | null;
}

export interface TaylorResult {
  bank: 'FED' | 'ECB';
  as_of: string;
  actual_rate: number;
  at_floor: boolean;
  inputs: { inflation: number; inflation_month: string; rstar: number; output_gap: number; hlw_quarter: string };
  /** Published r* estimates known in the reading's month (HLW first). */
  rstar_estimates: { label: string; source: string; value: number; as_of: string }[];
  rules: TaylorRuleReading[];
  spread_bp: number | null;
  /** Prescriptions with today's estimates (by rule id) and as published then (`<id>_rt`, from 2016). */
  series: ({ month: string; actual: number } & Record<string, number | string | null>)[];
  realtime: { from: string; to: string; months: number; vintages: number } | null;
  labels: { rate: string; inflation: string; market: string; economy: string };
}

export interface TaylorResponse {
  fed: TaylorResult | null;
  ecb: TaylorResult | null;
  errors?: { fed: string | null; ecb: string | null };
  method?: string;
  generated_at: string;
}

export async function fetchTaylorRules(): Promise<TaylorResponse> {
  const { data, error } = await supabase.functions.invoke('taylor-rule', { body: {} });
  if (error) throw new Error(await functionError(error, data));
  // the deployment before the rebuild answered per bank with another shape (coefficients, time_series)
  if (!data || !('fed' in data)) throw new Error('The deployed taylor-rule function is older than this page: redeploy the edge functions.');
  return data as TaylorResponse;
}
