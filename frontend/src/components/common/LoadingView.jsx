import React from 'react';
import { Loader2 } from 'lucide-react';

export function LoadingBanner({ title = 'Loading...', subtitle, percent = null }) {
  const hasRealPercent = typeof percent === 'number' && !Number.isNaN(percent);
  return (
    <div
      role="status"
      aria-live="polite"
      className="mb-5 flex items-center gap-3.5 rounded-2xl border border-[#0071e3]/25 bg-white px-4 py-3.5 shadow-card dark:border-[#2997ff]/30 dark:bg-[#1d1d1f]"
    >
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#0071e3]/10 text-[#0071e3] dark:bg-[#2997ff]/15 dark:text-[#2997ff]">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">{title}</span>
          {hasRealPercent && (
            <span className="font-mono text-[11px] font-semibold text-[#0071e3] dark:text-[#2997ff]">
              {Math.round(percent)}%
            </span>
          )}
        </div>
        {subtitle && (
          <div className="mt-0.5 text-[11px] text-[#0000008f] dark:text-[#f5f5f7]/65">{subtitle}</div>
        )}
        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={hasRealPercent ? Math.round(percent) : undefined}
          className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.1]"
        >
          {hasRealPercent ? (
            <div
              className="h-full rounded-full bg-[#0071e3] transition-all duration-300 dark:bg-[#2997ff]"
              style={{ width: `${Math.max(2, Math.min(100, percent))}%` }}
            />
          ) : (
            <div className="animate-apple-bar h-full w-1/2 rounded-full bg-[#0071e3] dark:bg-[#2997ff]" />
          )}
        </div>
      </div>
    </div>
  );
}

export function LoadingView({ variant = 'cards', title = 'Loading...', subtitle, percent = null }) {
  return (
    <div>
      <LoadingBanner title={title} subtitle={subtitle} percent={percent} />

      {variant === 'table' && (
        <div className="overflow-hidden rounded-2xl border border-black/[0.08] bg-white p-4 shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f]">
          <div className="space-y-3">
            {[1, 2, 3, 4, 5].map((row) => (
              <div
                key={row}
                className="flex animate-pulse items-center justify-between gap-4 rounded-xl bg-[rgb(245,245,247)] px-4 py-3 dark:bg-black/45"
              >
                <div className="h-4 w-48 rounded bg-black/[0.08] dark:bg-white/[0.1]" />
                <div className="h-4 w-24 rounded bg-black/[0.08] dark:bg-white/[0.1]" />
                <div className="h-4 w-16 rounded bg-black/[0.08] dark:bg-white/[0.1]" />
                <div className="h-6 w-20 rounded-full bg-black/[0.08] dark:bg-white/[0.1]" />
              </div>
            ))}
          </div>
        </div>
      )}

      {variant === 'report' && (
        <div className="space-y-5">
          <div className="h-36 animate-pulse rounded-2xl border border-black/[0.08] bg-white p-6 dark:border-white/[0.12] dark:bg-[#1d1d1f]">
            <div className="h-4 w-32 rounded bg-black/[0.08] dark:bg-white/[0.1]" />
            <div className="mt-3 h-6 w-64 rounded bg-black/[0.08] dark:bg-white/[0.1]" />
            <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="h-9 rounded-xl bg-[rgb(245,245,247)] dark:bg-black/50" />
              <div className="h-9 rounded-xl bg-[rgb(245,245,247)] dark:bg-black/50" />
            </div>
          </div>
          <div className="h-56 animate-pulse rounded-2xl border border-black/[0.08] bg-white dark:border-white/[0.12] dark:bg-[#1d1d1f]" />
        </div>
      )}

      {variant === 'analysis' && (
        <div className="space-y-5">
          <div className="h-40 animate-pulse rounded-2xl border border-black/[0.08] bg-white dark:border-white/[0.12] dark:bg-[#1d1d1f]" />
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="h-80 animate-pulse rounded-2xl border border-black/[0.08] bg-white dark:border-white/[0.12] dark:bg-[#1d1d1f]" />
            <div className="h-80 animate-pulse rounded-2xl border border-black/[0.08] bg-white dark:border-white/[0.12] dark:bg-[#1d1d1f]" />
          </div>
        </div>
      )}

      {variant === 'screenshots' && (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {[1, 2].map((n) => (
            <div
              key={n}
              className="h-80 animate-pulse rounded-2xl border border-black/[0.08] bg-white p-4 dark:border-white/[0.12] dark:bg-[#1d1d1f]"
            >
              <div className="mb-3 h-5 w-44 rounded bg-black/[0.08] dark:bg-white/[0.1]" />
              <div className="h-60 rounded-xl bg-[rgb(245,245,247)] dark:bg-black/50" />
            </div>
          ))}
        </div>
      )}

      {variant === 'cards' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-96 animate-pulse rounded-2xl border border-black/[0.08] bg-white p-4 dark:border-white/[0.12] dark:bg-[#1d1d1f]"
            >
              <div className="mb-3 h-5 w-40 rounded bg-black/[0.08] dark:bg-white/[0.1]" />
              <div className="mb-4 h-40 rounded-xl bg-[rgb(245,245,247)] dark:bg-black/50" />
              <div className="space-y-2.5">
                <div className="h-2.5 rounded-full bg-black/[0.07] dark:bg-white/[0.08]" />
                <div className="h-2.5 rounded-full bg-black/[0.07] dark:bg-white/[0.08]" />
                <div className="h-2.5 rounded-full bg-black/[0.07] dark:bg-white/[0.08]" />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
