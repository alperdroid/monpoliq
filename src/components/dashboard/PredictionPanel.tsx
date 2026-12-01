import { cn } from '@/lib/utils';
import type { CurrencyPrediction } from '@/types/central-bank';
import type { TreasuryPrediction } from '@/lib/api/predictions';
import { TooltipInfo } from '@/components/ui/tooltip-info';
import { SignalBadge } from '@/components/analytics/SignalBadge';

/**
 * Gemini's EUR/USD and US 10-year views (monetary-intelligence). Its Fed and ECB next-meeting odds are no longer
 * shown: removed Dec 2026 at the owner's request because their stored record lost to market pricing.
 */
interface PredictionPanelProps {
  currencyPrediction: CurrencyPrediction;
  treasuryPrediction?: TreasuryPrediction;
  eurusdReasoning?: string;
  us10yReasoning?: string;
  generatedAt?: string;
  className?: string;
}

export function PredictionPanel({
  currencyPrediction, treasuryPrediction, eurusdReasoning, us10yReasoning, generatedAt, className,
}: PredictionPanelProps) {
  return (
    <div className={cn('rounded-xl border border-prediction/20 bg-card p-4 space-y-5 shadow-sm', className)}>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-2 h-2 rounded-full bg-prediction animate-pulse-glow" />
          <h3 className="text-sm font-semibold">AI market view: EUR/USD and US 10-year</h3>
          <TooltipInfo content="Written by Gemini from the scores, the data and short rates. Not tested against outcomes." />
        </div>
        {generatedAt && (
          <span className="text-[9px] text-muted-foreground font-mono">Generated: {new Date(generatedAt).toLocaleString()}</span>
        )}
      </div>

      <div className="space-y-4">
        {/* EUR/USD */}
        <div>
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium">{currencyPrediction.pair}</span>
            <div className="flex items-center gap-1.5">
              <SignalBadge label={currencyPrediction.direction.toUpperCase()} variant={currencyPrediction.direction} size="md" />
              <span className="text-[10px] text-muted-foreground font-mono">str: {(currencyPrediction.signal_strength * 100).toFixed(0)}%</span>
            </div>
          </div>
          {eurusdReasoning && (
            <p className="text-[13px] text-foreground/85 mt-2 leading-relaxed font-medium">{eurusdReasoning}</p>
          )}
        </div>

        {/* US 10Y Treasury */}
        {treasuryPrediction && (
          <div className="border-t border-border pt-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium">{treasuryPrediction.instrument}</span>
              <div className="flex items-center gap-1.5">
                <SignalBadge
                  label={treasuryPrediction.yield_bias.toUpperCase()}
                  variant={treasuryPrediction.yield_bias === 'higher' ? 'hawkish' : treasuryPrediction.yield_bias === 'lower' ? 'dovish' : 'neutral'}
                  size="md"
                />
                <span className="text-[10px] text-muted-foreground font-mono">str: {(treasuryPrediction.signal_strength * 100).toFixed(0)}%</span>
              </div>
            </div>
            {us10yReasoning && (
              <p className="text-[13px] text-foreground/85 mt-2 leading-relaxed font-medium">{us10yReasoning}</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
