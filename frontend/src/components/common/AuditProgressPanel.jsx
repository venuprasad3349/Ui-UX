import React from 'react';
import {
  CheckCircle2,
  XCircle,
  Loader2,
  Clock,
  Globe,
  RefreshCw,
  Monitor,
  Laptop,
  Tablet,
  Smartphone,
  Sparkles,
} from 'lucide-react';

const STAGES = [
  { key: 'queued', label: 'Queued' },
  { key: 'initializing_browser', label: 'Browser' },
  { key: 'loading_website', label: 'Loading' },
  { key: 'capturing_screenshots', label: 'Screenshots' },
  { key: 'responsive_analysis', label: 'Responsive' },
  { key: 'ux_journey_testing', label: 'UX Journeys' },
  { key: 'accessibility_testing', label: 'Accessibility' },
  { key: 'performance_testing', label: 'Performance' },
  { key: 'ai_visual_analysis', label: 'AI Vision' },
  { key: 'generating_recommendations', label: 'Recommendations' },
  { key: 'finalizing_results', label: 'Finalizing' },
  { key: 'completed', label: 'Done' },
];

const VIEWPORT_ITEMS = [
  { key: 'desktop', label: 'Desktop 1440', icon: Monitor },
  { key: 'laptop', label: 'Laptop 1024', icon: Laptop },
  { key: 'tablet', label: 'Tablet 768', icon: Tablet },
  { key: 'mobile', label: 'Mobile 390', icon: Smartphone },
];

function StatePill({ label, state, icon: Icon }) {
  const cls =
    state === 'passed'
      ? 'bg-emerald-500/15 text-emerald-700 border-emerald-500/30 dark:text-emerald-300'
      : state === 'failed'
      ? 'bg-rose-500/15 text-rose-700 border-rose-500/30 dark:text-rose-300'
      : state === 'running'
      ? 'bg-[#0071e3]/15 text-[#0071e3] border-[#0071e3]/40 dark:text-[#2997ff]'
      : 'bg-black/[0.04] text-[#0000008f] border-black/[0.08] dark:bg-white/[0.06] dark:text-[#f5f5f7]/60 dark:border-white/[0.1]';

  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-medium ${cls}`}>
      {state === 'running' ? (
        <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
      ) : state === 'passed' ? (
        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
      ) : state === 'failed' ? (
        <XCircle className="h-3 w-3" aria-hidden="true" />
      ) : Icon ? (
        <Icon className="h-3 w-3 opacity-60" aria-hidden="true" />
      ) : (
        <Clock className="h-3 w-3 opacity-60" aria-hidden="true" />
      )}
      {label}
    </span>
  );
}

export function AuditProgressPanel({
  progress,
  sseConnected = false,
  onRetryFailed = null,
  retrying = false,
}) {
  if (!progress) return null;

  const pct =
    progress.outcome === 'completed' || progress.outcome === 'partially_completed'
      ? 100
      : Math.min(95, Math.max(0, Number(progress.progressPercent ?? 2)));

  const currentStageIdx = Math.max(
    0,
    STAGES.findIndex((s) => s.key === progress.stage)
  );
  const siteList = Object.values(progress.sites || {});
  const isPartial = progress.outcome === 'partially_completed';
  const isFailed = progress.outcome === 'failed' || progress.status === 'failed';
  const hasFailures = isPartial || isFailed || siteList.some((s) => s.status === 'failed');

  const estSec =
    typeof progress.estimatedRemainingMs === 'number' && progress.estimatedRemainingMs > 0
      ? Math.max(1, Math.round(progress.estimatedRemainingMs / 1000))
      : null;

  return (
    <section
      role="status"
      aria-live="polite"
      aria-label="Real-time audit progress"
      className="mb-6 rounded-2xl border border-[#0071e3]/25 bg-white p-5 shadow-card dark:border-[#2997ff]/30 dark:bg-[#1d1d1f]"
    >
      {/* Top Status Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0071e3]/10 text-[#0071e3] dark:bg-[#2997ff]/15 dark:text-[#2997ff]">
            {isFailed ? (
              <XCircle className="h-5 w-5 text-rose-500" />
            ) : pct === 100 ? (
              <CheckCircle2 className="h-5 w-5 text-emerald-500" />
            ) : (
              <Sparkles className="h-5 w-5 animate-pulse" />
            )}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {progress.stageLabel || 'Analyzing'}
              </h3>
              <span className="rounded-full bg-[rgb(245,245,247)] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#0071e3] dark:bg-white/[0.08] dark:text-[#2997ff]">
                {pct}%
              </span>
              {sseConnected && pct < 100 && !isFailed && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                  <span className="h-1.5 w-1.5 animate-ping rounded-full bg-emerald-500" /> Live SSE
                </span>
              )}
              {estSec !== null && (
                <span className="rounded-full bg-[rgb(245,245,247)] px-2.5 py-0.5 font-mono text-[10px] text-[#0000008f] dark:bg-white/[0.08] dark:text-[#f5f5f7]/65">
                  Est. remaining ~{estSec}s (based on historical runs)
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-[#0000008f] dark:text-[#f5f5f7]/70">
              {progress.currentSite
                ? `Scanning ${progress.currentSite.developerLabel} (${progress.currentSite.url}) — ${progress.message}`
                : progress.message}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="font-mono text-xs text-[#0000008f] dark:text-[#f5f5f7]/65">
            {progress.completedCount ?? 0}/{progress.totalCount ?? siteList.length} completed
          </span>
          {hasFailures && onRetryFailed && (
            <button
              type="button"
              onClick={onRetryFailed}
              disabled={retrying}
              className="inline-flex items-center gap-1.5 rounded-full bg-amber-500 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-amber-600 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${retrying ? 'animate-spin' : ''}`} />
              {retrying ? 'Retrying...' : 'Retry Failed Stages'}
            </button>
          )}
        </div>
      </div>

      {/* Authoritative Progress Bar */}
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        className="mt-3.5 h-2 w-full overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.1]"
      >
        <div
          className={`h-full rounded-full transition-all duration-300 ${
            isFailed ? 'bg-rose-500' : isPartial ? 'bg-amber-500' : pct === 100 ? 'bg-emerald-500' : 'bg-[#0071e3] dark:bg-[#2997ff]'
          }`}
          style={{ width: `${Math.max(2, pct)}%` }}
        />
      </div>

      {/* Backend Pipeline Stage Stepper */}
      <div className="mt-4 flex gap-1.5 overflow-x-auto pb-1">
        {STAGES.map((st, idx) => {
          const isDone = pct === 100 ? !isFailed : idx < currentStageIdx;
          const isCurrent = pct < 100 && !isFailed && idx === currentStageIdx;
          return (
            <span
              key={st.key}
              className={`shrink-0 rounded-lg px-2 py-1 text-[10px] font-medium transition ${
                isCurrent
                  ? 'bg-[#0071e3] text-white shadow-sm'
                  : isDone
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'bg-[rgb(245,245,247)] text-[#0000008f] dark:bg-black/45 dark:text-[#f5f5f7]/55'
              }`}
            >
              {st.label}
            </span>
          );
        })}
      </div>

      {/* Independent Per-Website & Per-Viewport Progress */}
      {siteList.length > 0 && (
        <div className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-2">
          {siteList.map((s) => (
            <div
              key={s.slot}
              className="rounded-xl border border-black/[0.06] bg-[rgb(245,245,247)] p-3.5 text-xs dark:border-white/[0.08] dark:bg-black/45"
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <Globe className="h-3.5 w-3.5 shrink-0 text-[#0071e3]" />
                  <span className="truncate font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    Website {s.slot}: {s.developerLabel}
                  </span>
                </div>
                <span className="shrink-0 font-mono text-[11px] font-medium text-[#0000008f] dark:text-[#f5f5f7]/70">
                  {s.stageLabel}
                </span>
              </div>

              <div className="mb-2 flex flex-wrap gap-1.5">
                {VIEWPORT_ITEMS.map((vp) => (
                  <StatePill
                    key={vp.key}
                    label={vp.label}
                    state={s.viewports?.[vp.key] || 'pending'}
                    icon={vp.icon}
                  />
                ))}
              </div>

              <div className="flex flex-wrap gap-1.5">
                <StatePill label="Screenshots" state={s.checks?.screenshots || 'pending'} />
                <StatePill
                  label={`UX (${s.uxStats?.passed ?? 0}✓/${s.uxStats?.failed ?? 0}✕)`}
                  state={s.checks?.uxJourneys || 'pending'}
                />
                <StatePill label="A11y" state={s.checks?.accessibility || 'pending'} />
                <StatePill label="Lighthouse" state={s.checks?.performance || 'pending'} />
                <StatePill label="AI Vision" state={s.checks?.aiVisual || 'pending'} />
              </div>

              {s.error && (
                <div className="mt-2 rounded-lg bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-700 dark:text-rose-300">
                  {s.error}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

