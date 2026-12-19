import React from 'react';
import { Trophy, ExternalLink, Monitor, Smartphone, Tablet, AlertTriangle } from 'lucide-react';
import {
  computeOverallFromDevices,
  getScoreTier,
  resolveSiteWeightList,
} from '../../utils/scoring';
import { ProgressBar } from '../common/ProgressBar';
import { ScoreBadge } from '../common/ScoreBadge';

export function SiteComparisonCard({
  site,
  mode = 'overall', // overall | desktop | mobile | tablet
  viewportMode = 'desktop',
  isWinner = false,
  desktopWeight = 0.4,
  mobileWeight = 0.6,
  tabletWeight = 0,
}) {
  const scores = site?.scores || {};
  const desktopScores = scores.desktop || null;
  const mobileScores = scores.mobile || null;
  const tabletScores = scores.tablet || null;

  const activeDevice =
    mode === 'desktop' ? desktopScores : mode === 'mobile' ? mobileScores : mode === 'tablet' ? tabletScores : null;
  const activeWeightList = resolveSiteWeightList([site], mode);

  const displayedScore =
    mode === 'desktop'
      ? desktopScores?.score ?? null
      : mode === 'mobile'
      ? mobileScores?.score ?? null
      : mode === 'tablet'
      ? tabletScores?.score ?? null
      : desktopScores && mobileScores
      ? computeOverallFromDevices(
          desktopScores.score,
          mobileScores.score,
          desktopWeight,
          mobileWeight,
          tabletScores?.score ?? null,
          tabletWeight
        )
      : scores.overall ?? null;

  const effectiveViewport =
    mode === 'mobile' ? 'mobile' : mode === 'tablet' ? 'tablet' : mode === 'desktop' ? 'desktop' : viewportMode;
  const tier = getScoreTier(displayedScore);
  const imageUrl =
    effectiveViewport === 'mobile'
      ? site?.screenshots?.mobileUrl || site?.screenshots?.desktopUrl
      : effectiveViewport === 'tablet'
      ? site?.screenshots?.tabletUrl || site?.screenshots?.desktopUrl
      : site?.screenshots?.desktopUrl;

  const activeIssues = activeDevice?.issues || [];

  return (
    <div
      className={`flex flex-col overflow-hidden rounded-2xl border bg-white shadow-card transition dark:bg-[#1d1d1f] ${
        isWinner
          ? 'border-emerald-500/70 ring-2 ring-emerald-500/20 dark:border-emerald-400/70'
          : 'border-black/[0.08] dark:border-white/[0.12]'
      }`}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3 border-b border-black/[0.06] p-4 dark:border-white/[0.08]">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-[#1d1d1f] text-xs font-bold text-white dark:bg-white/[0.12] dark:text-[#f5f5f7]">
              {site.slot}
            </span>
            <h3 className="truncate text-sm font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
              {site.developerLabel}
            </h3>
          </div>
          <a
            href={site.url}
            target="_blank"
            rel="noreferrer"
            className="mt-1 inline-flex max-w-full items-center gap-1 truncate text-xs text-[#0000008f] hover:text-[#0071e3] dark:text-[#f5f5f7]/60 dark:hover:text-[#2997ff]"
          >
            <span className="truncate">{site.url}</span>
            <ExternalLink className="h-3 w-3 shrink-0" />
          </a>
        </div>

        <div className="flex flex-col items-end gap-1">
          {site.status === 'failed' ? (
            <span className="inline-flex items-center rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
              Failed
            </span>
          ) : (
            scores.rank &&
            mode === 'overall' && (
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  scores.rank === 1
                    ? 'bg-emerald-600 text-white'
                    : 'bg-[rgb(245,245,247)] text-[#1d1d1f] dark:bg-white/[0.1] dark:text-[#f5f5f7]'
                }`}
              >
                {scores.rank === 1 && <Trophy className="h-3 w-3" />}
                Rank #{scores.rank}
              </span>
            )
          )}
          <ScoreBadge score={displayedScore} />
        </div>
      </div>

      {/* Independent Desktop vs Tablet vs Mobile Score Strip in Overall Mode */}
      {mode === 'overall' && (desktopScores || mobileScores || tabletScores) && (
        <div className="grid grid-cols-3 gap-1.5 border-b border-black/[0.06] bg-[rgb(245,245,247)]/60 px-3 py-2.5 text-xs dark:border-white/[0.08] dark:bg-black/30">
          <div className="flex items-center justify-between rounded-lg bg-white px-2 py-1.5 dark:bg-[#1d1d1f]">
            <span className="inline-flex items-center gap-1 text-[10px] text-[#0000008f] dark:text-[#f5f5f7]/60">
              <Monitor className="h-3 w-3" /> Desk
            </span>
            <span className="font-mono text-[11px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
              {desktopScores?.tested === false ? 'Not Tested' : desktopScores?.score ?? 'Not Tested'}
            </span>
          </div>
          <div className="flex items-center justify-between rounded-lg bg-white px-2 py-1.5 dark:bg-[#1d1d1f]">
            <span className="inline-flex items-center gap-1 text-[10px] text-[#0000008f] dark:text-[#f5f5f7]/60">
              <Tablet className="h-3 w-3" /> Tab
            </span>
            <span className="font-mono text-[11px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
              {tabletScores?.tested ? tabletScores?.score ?? 'Not Tested' : 'Not Tested'}
            </span>
          </div>
          <div className="flex items-center justify-between rounded-lg bg-white px-2 py-1.5 dark:bg-[#1d1d1f]">
            <span className="inline-flex items-center gap-1 text-[10px] text-[#0000008f] dark:text-[#f5f5f7]/60">
              <Smartphone className="h-3 w-3" /> Mob
            </span>
            <span className="font-mono text-[11px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
              {mobileScores?.tested === false ? 'Not Tested' : mobileScores?.score ?? 'Not Tested'}
            </span>
          </div>
        </div>
      )}

      {/* Screenshot Preview */}
      <div className="relative bg-[rgb(245,245,247)] p-3 dark:bg-black/60">
        <div className="mb-2 flex items-center justify-between text-[11px] text-[#0000008f] dark:text-[#f5f5f7]/60">
          <span className="inline-flex items-center gap-1">
            {effectiveViewport === 'mobile' ? <Smartphone className="h-3 w-3" /> : <Monitor className="h-3 w-3" />}
            {effectiveViewport === 'mobile' ? '390×844 Mobile' : '1440×900 Desktop'}
          </span>
          <span className={`font-medium ${tier.textClass}`}>{tier.label}</span>
        </div>

        <div
          className={`overflow-hidden rounded-xl border border-black/[0.08] bg-white dark:border-white/[0.1] dark:bg-[#1d1d1f] ${
            effectiveViewport === 'mobile' ? 'mx-auto max-w-[180px]' : 'w-full'
          }`}
        >
          {imageUrl ? (
            <img
              src={imageUrl}
              alt={`${site.developerLabel} ${effectiveViewport} screenshot`}
              className="h-44 w-full object-cover object-top"
            />
          ) : site.status === 'failed' ? (
            <div className="flex h-44 flex-col items-center justify-center p-3 text-center text-xs text-rose-600 dark:text-rose-400">
              <span className="font-semibold">Capture / Analysis Failed</span>
              <span className="mt-1 line-clamp-4 font-mono text-[10px] opacity-85">
                {site.errorMessage || 'Unknown browser error'}
              </span>
            </div>
          ) : (
            <div className="flex h-44 items-center justify-center text-xs text-[#0000008f] dark:text-[#f5f5f7]/50">
              Not Tested
            </div>
          )}
        </div>
      </div>

      {/* Category Progress Bars (device-independent when desktop/mobile tab is active) */}
      <div className="flex-1 space-y-2.5 p-4">
        {activeWeightList.map((cat) => {
          const val =
            mode === 'desktop'
              ? desktopScores?.[cat.key]
              : mode === 'mobile'
              ? mobileScores?.[cat.key]
              : scores[cat.key];
          return (
            <ProgressBar
              key={cat.key}
              label={cat.shortLabel || cat.label}
              score={val}
              weightPercent={cat.percent}
            />
          );
        })}

        {activeIssues.length > 0 && (
          <div className="mt-3 rounded-xl bg-rose-50/70 p-2.5 text-[11px] text-rose-800 dark:bg-rose-950/35 dark:text-rose-300">
            <div className="mb-1 flex items-center gap-1 font-semibold">
              <AlertTriangle className="h-3 w-3" />
              {mode === 'desktop' ? 'Desktop Issues' : 'Mobile Issues'} ({activeIssues.length})
            </div>
            <ul className="list-disc space-y-0.5 pl-4">
              {activeIssues.slice(0, 4).map((iss, idx) => (
                <li key={idx}>{iss}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
