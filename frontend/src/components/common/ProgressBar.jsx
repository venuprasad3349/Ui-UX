import React from 'react';
import { getScoreTier } from '../../utils/scoring';

export function ProgressBar({ label, score, weightPercent }) {
  const tier = getScoreTier(score);
  const hasScore = score !== null && score !== undefined && !Number.isNaN(Number(score));
  const clamped = hasScore ? Math.max(0, Math.min(100, Number(score))) : 0;

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
          {label}
          {weightPercent !== undefined && (
            <span className="ml-1.5 font-normal text-[#0000008f] dark:text-[#f5f5f7]/55">({weightPercent}%)</span>
          )}
        </span>
        <span className={`font-mono font-semibold ${tier.textClass}`}>
          {hasScore ? score : 'Not Tested'}
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.1]">
        <div
          className={`h-full rounded-full transition-all duration-500 ${tier.barClass}`}
          style={{ width: `${clamped}%` }}
        />
      </div>
    </div>
  );
}
