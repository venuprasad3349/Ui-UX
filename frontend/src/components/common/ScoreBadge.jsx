import React from 'react';
import { getScoreTier } from '../../utils/scoring';

export function ScoreBadge({ score, size = 'md' }) {
  const tier = getScoreTier(score);
  const hasScore = score !== null && score !== undefined && !Number.isNaN(Number(score));
  const sizeClass =
    size === 'lg'
      ? 'px-3 py-1 text-sm font-semibold'
      : size === 'sm'
      ? 'px-2 py-0.5 text-xs font-medium'
      : 'px-2.5 py-0.5 text-xs font-semibold';

  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border ${tier.badgeClass} ${sizeClass}`}>
      {hasScore ? (
        <>
          <span className="font-mono">{score}</span>
          <span className="opacity-80">/ 100</span>
        </>
      ) : (
        <span>Not Tested</span>
      )}
    </span>
  );
}
