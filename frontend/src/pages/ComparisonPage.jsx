import React, { useEffect, useMemo, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  Monitor,
  Smartphone,
  Tablet,
  Columns3,
  AlertTriangle,
  Sparkles,
  FileText,
  RefreshCw,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { useAuditDetail } from '../hooks/useAuditDetail';
import { auditsApi } from '../api/auditsApi';
import { PageHeader } from '../components/layout/PageHeader';
import { SiteSelectorBar } from '../components/common/SiteSelectorBar';
import { EmptyAuditState } from '../components/common/EmptyAuditState';
import { LoadingView } from '../components/common/LoadingView';
import { AuditProgressPanel } from '../components/common/AuditProgressPanel';
import { SiteComparisonCard } from '../components/comparison/SiteComparisonCard';
import { CategoryBarChart } from '../components/charts/CategoryBarChart';
import { DimensionRadarChart } from '../components/charts/DimensionRadarChart';
import { ScoreBadge } from '../components/common/ScoreBadge';
import { computeOverallFromDevices, resolveSiteWeightList } from '../utils/scoring';
import { useEvaluationSettings } from '../context/EvaluationSettingsContext';

const TABS = [
  { id: 'overall', label: 'Overall Comparison', icon: Columns3 },
  { id: 'desktop', label: 'Desktop Analysis', icon: Monitor },
  { id: 'mobile', label: 'Mobile Analysis', icon: Smartphone },
  { id: 'tablet', label: 'Tablet Analysis', icon: Tablet },
  { id: 'issues', label: 'Technical Issues', icon: AlertTriangle },
  { id: 'ai', label: 'AI Recommendations', icon: Sparkles },
];

export function ComparisonPage() {
  const { id } = useParams();
  const { settings } = useEvaluationSettings();
  const {
    audit,
    progress,
    sseConnected,
    loading,
    actionLoading,
    error,
    triggerCapture,
    triggerAnalysis,
    triggerRetryFailed,
    reload,
  } = useAuditDetail(id);
  const [activeTab, setActiveTab] = useState('overall');
  const [viewportMode, setViewportMode] = useState('overall');
  const [desktopWeightPct, setDesktopWeightPct] = useState(settings.desktopWeightPct ?? 40);
  const [comparingShots, setComparingShots] = useState(false);
  const [shotComparison, setShotComparison] = useState(null);

  useEffect(() => {
    const savedDesktopWeight = audit?.sites?.[0]?.scores?.config?.desktopWeight;
    if (typeof savedDesktopWeight === 'number') {
      setDesktopWeightPct(Math.round(savedDesktopWeight * 100));
    }
  }, [audit?.id]);

  const desktopWeight = desktopWeightPct / 100;
  const mobileWeight = (100 - desktopWeightPct) / 100;

  const sites = audit?.sites || [];
  const desktopWeightList = resolveSiteWeightList(sites, 'desktop');
  const mobileWeightList = resolveSiteWeightList(sites, 'mobile');

  const rankedSites = useMemo(() => {
    const withRecalc = sites.map((site) => {
      const dScore = site?.scores?.desktop?.score;
      const mScore = site?.scores?.mobile?.score;
      const overall =
        site?.scores?.desktop && site?.scores?.mobile
          ? computeOverallFromDevices(dScore, mScore, desktopWeight, mobileWeight)
          : site?.scores?.overall ?? null;
      return {
        ...site,
        computedOverall: overall,
      };
    });

    const sorted = [...withRecalc].sort(
      (a, b) => (b.computedOverall ?? -1) - (a.computedOverall ?? -1)
    );
    const rankMap = new Map(sorted.map((s, idx) => [s.slot, idx + 1]));
    return withRecalc.map((s) => ({
      ...s,
      scores: {
        ...(s.scores || {}),
        overall: s.computedOverall,
        rank: s.status === 'completed' ? rankMap.get(s.slot) : null,
      },
    }));
  }, [sites, desktopWeight, mobileWeight]);

  const winnerSlot = [...rankedSites]
    .filter((s) => s.status === 'completed' && typeof s.computedOverall === 'number')
    .sort((a, b) => (b.computedOverall ?? -1) - (a.computedOverall ?? -1))[0]?.slot;

  const hasFailuresOrIncomplete = Boolean(audit) && sites.some((s) => s.status !== 'completed');

  const deviceSummaryChartData = rankedSites.map((s) => ({
    name: `Site ${s.slot}`,
    Desktop: s.scores?.desktop?.score ?? 0,
    Mobile: s.scores?.mobile?.score ?? 0,
    Overall: s.computedOverall ?? 0,
  }));

  const handleRetryPipeline = async () => {
    await triggerCapture();
    await triggerAnalysis({ forceRefresh: true });
  };

  const activeShotComparison = shotComparison || audit?.report?.screenshotComparison || null;

  const handleRunShotComparison = async () => {
    if (!audit) return;
    setComparingShots(true);
    try {
      const res = await auditsApi.runScreenshotComparison(audit.id);
      setShotComparison(res.screenshotComparison);
      await reload?.();
    } finally {
      setComparingShots(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Comparison Dashboard"
        subtitle={
          audit
            ? `${audit.title} — Independent Desktop (1440×900), Mobile (390×844), & Tablet (768×1024) audits`
            : 'Loading comparison...'
        }
        actions={
          <>
            {hasFailuresOrIncomplete && (
              <button
                type="button"
                onClick={handleRetryPipeline}
                disabled={actionLoading}
                className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-200"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${actionLoading ? 'animate-spin' : ''}`} />
                {actionLoading ? 'Running Capture & Analysis...' : 'Retry Capture & Analysis'}
              </button>
            )}

            {activeTab === 'overall' && (
              <div className="inline-flex rounded-full border border-black/[0.1] bg-white p-1 dark:border-white/[0.14] dark:bg-[#1d1d1f]">
                <button
                  type="button"
                  onClick={() => setViewportMode('overall')}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium ${
                    viewportMode === 'overall'
                      ? 'bg-[#1d1d1f] text-white dark:bg-[#0071e3]'
                      : 'text-[#0000008f] dark:text-[#f5f5f7]/65'
                  }`}
                >
                  <Columns3 className="h-3.5 w-3.5" />
                  Overall
                </button>
                <button
                  type="button"
                  onClick={() => setViewportMode('desktop')}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium ${
                    viewportMode === 'desktop'
                      ? 'bg-[#1d1d1f] text-white dark:bg-[#0071e3]'
                      : 'text-[#0000008f] dark:text-[#f5f5f7]/65'
                  }`}
                >
                  <Monitor className="h-3.5 w-3.5" />
                  Desktop
                </button>
                <button
                  type="button"
                  onClick={() => setViewportMode('mobile')}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium ${
                    viewportMode === 'mobile'
                      ? 'bg-[#1d1d1f] text-white dark:bg-[#0071e3]'
                      : 'text-[#0000008f] dark:text-[#f5f5f7]/65'
                  }`}
                >
                  <Smartphone className="h-3.5 w-3.5" />
                  Mobile
                </button>
              </div>
            )}

            {audit && (
              <Link
                to={`/audits/${audit.id}/report`}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#1d1d1f] px-4 py-2 text-xs font-semibold text-white hover:bg-black dark:bg-[#0071e3] dark:hover:bg-[#0077ed]"
              >
                <FileText className="h-3.5 w-3.5" />
                View Final Report
              </Link>
            )}
          </>
        }
      />

      {(error || audit?.errorMessage) && (
        <div className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
          <strong>Error:</strong> {error || audit.errorMessage}
        </div>
      )}

      {(actionLoading ||
        audit?.status === 'analyzing' ||
        audit?.status === 'capturing' ||
        progress?.outcome === 'partially_completed' ||
        progress?.outcome === 'failed') &&
        progress && (
          <AuditProgressPanel
            progress={progress}
            sseConnected={sseConnected}
            onRetryFailed={hasFailuresOrIncomplete ? triggerRetryFailed : null}
            retrying={actionLoading}
          />
        )}

      {loading ? (
        <LoadingView
          variant="cards"
          title="Loading Comparison Dashboard..."
          subtitle="Fetching independent desktop, mobile, and tablet results."
        />
      ) : !audit ? (
        <EmptyAuditState title="No Comparison Available" />
      ) : (
        <div className="space-y-6">
          <SiteSelectorBar auditId={audit.id} sites={[]} />

          {/* 6 Dashboard Tabs */}
          <div className="flex gap-1.5 overflow-x-auto rounded-2xl border border-black/[0.08] bg-white p-1.5 shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f]">
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                    isActive
                      ? 'bg-[#1d1d1f] text-white shadow-sm dark:bg-[#0071e3]'
                      : 'text-[#0000008f] hover:bg-black/[0.04] hover:text-[#1d1d1f] dark:text-[#f5f5f7]/70 dark:hover:bg-white/[0.08] dark:hover:text-[#f5f5f7]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* TAB 1: OVERALL COMPARISON */}
          {activeTab === 'overall' && (
            <div className="space-y-6">
              {/* Configurable Desktop / Mobile Weight Controls */}
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-black/[0.08] bg-white px-5 py-3.5 text-xs shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f]">
                <div>
                  <span className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    Overall Formula:
                  </span>{' '}
                  <span className="font-mono text-[#0000008f] dark:text-[#f5f5f7]/70">
                    (Desktop × {desktopWeight.toFixed(2)}) + (Mobile × {mobileWeight.toFixed(2)})
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-mono text-[11px] text-[#0000008f] dark:text-[#f5f5f7]/70">
                    Desktop {desktopWeightPct}% / Mobile {100 - desktopWeightPct}%
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={desktopWeightPct}
                    onChange={(e) => setDesktopWeightPct(Number(e.target.value))}
                    aria-label="Desktop vs Mobile Weight"
                    className="w-36 accent-[#0071e3]"
                  />
                  <button
                    type="button"
                    onClick={() => setDesktopWeightPct(40)}
                    className="rounded-full border border-black/[0.1] px-2.5 py-1 text-[11px] font-medium hover:bg-black/[0.04] dark:border-white/[0.14]"
                  >
                    Reset 40/60
                  </button>
                </div>
              </div>

              <div
                className={`grid grid-cols-1 gap-4 ${
                  rankedSites.length === 1
                    ? 'max-w-xl'
                    : rankedSites.length === 2
                    ? 'md:grid-cols-2'
                    : rankedSites.length === 3
                    ? 'md:grid-cols-2 xl:grid-cols-3'
                    : rankedSites.length === 4
                    ? 'md:grid-cols-2 xl:grid-cols-4'
                    : 'md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-5'
                }`}
              >
                {rankedSites.map((site) => (
                  <SiteComparisonCard
                    key={site.id || site.slot}
                    site={site}
                    mode={viewportMode}
                    viewportMode={viewportMode === 'mobile' ? 'mobile' : 'desktop'}
                    desktopWeight={desktopWeight}
                    mobileWeight={mobileWeight}
                    isWinner={site.slot === winnerSlot && site.status === 'completed'}
                  />
                ))}
              </div>

              <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                {/* Desktop vs Mobile vs Overall Bar Chart */}
                <div className="rounded-2xl border border-black/[0.08] bg-white p-5 shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f]">
                  <div className="mb-4">
                    <h3 className="text-sm font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                      Desktop vs Mobile vs Overall Score
                    </h3>
                    <p className="text-xs text-[#0000008f] dark:text-[#f5f5f7]/60">
                      Independent device scores compared side-by-side
                    </p>
                  </div>
                  <div className="h-72 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={deviceSummaryChartData} margin={{ top: 8, right: 12, left: -12, bottom: 8 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.5} />
                        <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Legend wrapperStyle={{ fontSize: '12px' }} />
                        <Bar dataKey="Desktop" fill="#0071e3" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="Mobile" fill="#10b981" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="Overall" fill="#1d1d1f" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <DimensionRadarChart sites={rankedSites} mode={viewportMode} />
              </div>

              {/* AI Screenshot Comparison (Multi-site Visual Differences) */}
              {rankedSites.filter((s) => s.status === 'completed').length >= 2 && (
                <div className="rounded-2xl border border-black/[0.08] bg-white p-5 shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f]">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.06] pb-3 dark:border-white/[0.08]">
                    <div>
                      <div className="flex items-center gap-2">
                        <Sparkles className="h-4 w-4 text-[#0071e3] dark:text-[#2997ff]" />
                        <h3 className="text-sm font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                          AI Screenshot Comparison Across Viewports
                        </h3>
                      </div>
                      <p className="mt-0.5 text-xs text-[#0000008f] dark:text-[#f5f5f7]/60">
                        Side-by-side comparison under identical 1440×900, 768×1024 &amp; 390×844 captures with evidence.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleRunShotComparison}
                      disabled={comparingShots}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#1d1d1f] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-black disabled:opacity-50 dark:bg-[#0071e3]"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${comparingShots ? 'animate-spin' : ''}`} />
                      {comparingShots ? 'Comparing...' : activeShotComparison ? 'Refresh AI Comparison' : 'Run AI Screenshot Comparison'}
                    </button>
                  </div>

                  {activeShotComparison ? (
                    <div className="space-y-4 text-xs">
                      <p className="rounded-xl bg-[rgb(245,245,247)] px-4 py-3 text-[#1d1d1f] dark:bg-black/45 dark:text-[#f5f5f7]/85">
                        {activeShotComparison.summary}
                      </p>
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                        {(activeShotComparison.majorDifferences || []).map((diff, idx) => (
                          <div key={idx} className="rounded-xl border border-black/[0.06] bg-[rgb(245,245,247)] p-3.5 dark:border-white/[0.08] dark:bg-black/45">
                            <div className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">{diff.dimension}</div>
                            <p className="mt-1 text-[#0000008f] dark:text-[#f5f5f7]/75">{diff.summary}</p>
                            <div className="mt-1.5 font-mono text-[10px] text-[#0071e3] dark:text-[#2997ff]">
                              Evidence: {diff.evidence}
                            </div>
                          </div>
                        ))}
                      </div>
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                        {(activeShotComparison.strongerPatterns || []).map((sp, idx) => (
                          <div key={`sp-${idx}`} className="rounded-xl bg-emerald-500/10 p-3.5">
                            <div className="font-semibold text-emerald-700 dark:text-emerald-400">
                              Stronger Patterns — {sp.developer}
                            </div>
                            <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[#1d1d1f] dark:text-[#f5f5f7]/85">
                              {(sp.patterns || []).map((p, i) => <li key={i}>{p}</li>)}
                            </ul>
                            <div className="mt-1.5 font-mono text-[10px] opacity-75">{sp.evidence}</div>
                          </div>
                        ))}
                        {(activeShotComparison.weakerPatterns || []).map((wp, idx) => (
                          <div key={`wp-${idx}`} className="rounded-xl bg-rose-500/10 p-3.5">
                            <div className="font-semibold text-rose-700 dark:text-rose-400">
                              Weaker Patterns — {wp.developer}
                            </div>
                            <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[#1d1d1f] dark:text-[#f5f5f7]/85">
                              {(wp.patterns || []).map((p, i) => <li key={i}>{p}</li>)}
                            </ul>
                            <div className="mt-1.5 font-mono text-[10px] opacity-75">{wp.evidence}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-[#0000008f] dark:text-[#f5f5f7]/60">
                      Click <strong>Run AI Screenshot Comparison</strong> to inspect cross-site visual differences, stronger/weaker patterns, and evidence.
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: DESKTOP ANALYSIS */}
          {activeTab === 'desktop' && (
            <div className="space-y-6">
              <div className="rounded-2xl border border-black/[0.08] bg-white px-5 py-3 text-xs shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f]">
                <strong>Desktop Weights (1440×900 • {desktopWeightList.length} active):</strong>{' '}
                {desktopWeightList.map((w) => `${w.shortLabel} ${w.percent}%`).join(' • ')}
              </div>

              <div
                className={`grid grid-cols-1 gap-4 ${
                  rankedSites.length === 1
                    ? 'max-w-xl'
                    : rankedSites.length === 2
                    ? 'md:grid-cols-2'
                    : 'md:grid-cols-2 xl:grid-cols-3'
                }`}
              >
                {rankedSites.map((site) => (
                  <SiteComparisonCard key={site.slot} site={site} mode="desktop" />
                ))}
              </div>

              <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                <CategoryBarChart sites={rankedSites} mode="desktop" />
                <DimensionRadarChart sites={rankedSites} mode="desktop" />
              </div>
            </div>
          )}

          {/* TAB 3: MOBILE ANALYSIS */}
          {activeTab === 'mobile' && (
            <div className="space-y-6">
              <div className="rounded-2xl border border-black/[0.08] bg-white px-5 py-3 text-xs shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f]">
                <strong>Mobile Weights (390×844 &amp; 360×800 • {mobileWeightList.length} active):</strong>{' '}
                {mobileWeightList.map((w) => `${w.shortLabel} ${w.percent}%`).join(' • ')}
              </div>

              <div
                className={`grid grid-cols-1 gap-4 ${
                  rankedSites.length === 1
                    ? 'max-w-xl'
                    : rankedSites.length === 2
                    ? 'md:grid-cols-2'
                    : 'md:grid-cols-2 xl:grid-cols-3'
                }`}
              >
                {rankedSites.map((site) => (
                  <SiteComparisonCard key={site.slot} site={site} mode="mobile" />
                ))}
              </div>

              <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                <CategoryBarChart sites={rankedSites} mode="mobile" />
                <DimensionRadarChart sites={rankedSites} mode="mobile" />
              </div>
            </div>
          )}

          {/* TAB 4: TABLET & LAPTOP BREAKPOINT ANALYSIS */}
          {activeTab === 'tablet' && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              {rankedSites.map((site) => {
                const tablet = site.objectiveMetrics?.tablet || {};
                const dResp = site.objectiveMetrics?.desktop?.responsiveness || {};
                const mResp = site.objectiveMetrics?.mobile?.responsiveness || {};
                const tabletImg = site.screenshots?.tabletUrl || tablet.screenshotUrl;
                const laptopImg = site.screenshots?.laptopUrl || tablet.laptopScreenshotUrl;
                return (
                  <div
                    key={site.slot}
                    className="rounded-2xl border border-black/[0.08] bg-white p-5 shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f]"
                  >
                    <div className="mb-3 flex items-center justify-between">
                      <div>
                        <h3 className="text-sm font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                          Website {site.slot} — {site.developerLabel}
                        </h3>
                        <p className="font-mono text-[11px] text-[#0000008f] dark:text-[#f5f5f7]/60">{site.url}</p>
                      </div>
                      <ScoreBadge score={site.scores?.responsiveness} size="sm" />
                    </div>

                    <div className="mb-4 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                      <div className="rounded-xl bg-[rgb(245,245,247)] p-2.5 dark:bg-black/50">
                        <div className="text-[10px] text-[#0000008f] dark:text-[#f5f5f7]/60">Laptop (1024px)</div>
                        <div className="font-mono font-semibold">{dResp.laptopOverflowPx ?? tablet.laptopOverflowPx ?? '—'} px</div>
                      </div>
                      <div className="rounded-xl bg-[rgb(245,245,247)] p-2.5 dark:bg-black/50">
                        <div className="text-[10px] text-[#0000008f] dark:text-[#f5f5f7]/60">Tablet (768px)</div>
                        <div className="font-mono font-semibold">{dResp.tabletOverflowPx ?? tablet.overflowPx ?? '—'} px</div>
                      </div>
                      <div className="rounded-xl bg-[rgb(245,245,247)] p-2.5 dark:bg-black/50">
                        <div className="text-[10px] text-[#0000008f] dark:text-[#f5f5f7]/60">Mobile (390px)</div>
                        <div className="font-mono font-semibold">{mResp.mobileOverflowPx ?? '—'} px</div>
                      </div>
                      <div className="rounded-xl bg-[rgb(245,245,247)] p-2.5 dark:bg-black/50">
                        <div className="text-[10px] text-[#0000008f] dark:text-[#f5f5f7]/60">Small (360px)</div>
                        <div className="font-mono font-semibold">{mResp.smallMobileOverflowPx ?? '—'} px</div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="rounded-xl bg-[rgb(245,245,247)] p-2.5 dark:bg-black/50">
                        <div className="mb-1.5 text-[11px] font-medium text-[#0000008f] dark:text-[#f5f5f7]/60">
                          Tablet 768×1024
                        </div>
                        {tabletImg ? (
                          <img src={tabletImg} alt={`${site.developerLabel} tablet`} className="h-44 w-full rounded-lg object-cover object-top" />
                        ) : (
                          <div className="flex h-44 items-center justify-center text-xs text-[#0000008f] dark:text-[#f5f5f7]/60">Not Tested</div>
                        )}
                      </div>
                      <div className="rounded-xl bg-[rgb(245,245,247)] p-2.5 dark:bg-black/50">
                        <div className="mb-1.5 text-[11px] font-medium text-[#0000008f] dark:text-[#f5f5f7]/60">
                          Laptop 1024×768
                        </div>
                        {laptopImg ? (
                          <img src={laptopImg} alt={`${site.developerLabel} laptop`} className="h-44 w-full rounded-lg object-cover object-top" />
                        ) : (
                          <div className="flex h-44 items-center justify-center text-xs text-[#0000008f] dark:text-[#f5f5f7]/60">Not Tested</div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* TAB 5: TECHNICAL ISSUES WITH SCREENSHOT EVIDENCE */}
          {activeTab === 'issues' && (
            <div className="space-y-5">
              {rankedSites.map((site) => {
                const d = site.objectiveMetrics?.desktop || {};
                const m = site.objectiveMetrics?.mobile || {};
                const dIssues = site.scores?.desktop?.issues || d.issues || [];
                const mIssues = site.scores?.mobile?.issues || m.issues || [];
                return (
                  <div
                    key={site.slot}
                    className="rounded-2xl border border-black/[0.08] bg-white p-5 shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f]"
                  >
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.06] pb-3 dark:border-white/[0.08]">
                      <div>
                        <h3 className="text-sm font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                          Website {site.slot} — {site.developerLabel}
                        </h3>
                        <p className="font-mono text-[11px] text-[#0000008f] dark:text-[#f5f5f7]/60">{site.url}</p>
                      </div>
                      <div className="flex items-center gap-2 text-xs">
                        <span>Desktop:</span>
                        <ScoreBadge score={site.scores?.desktop?.score} size="sm" />
                        <span>Mobile:</span>
                        <ScoreBadge score={site.scores?.mobile?.score} size="sm" />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                      {/* Desktop Technical Issues + Evidence */}
                      <div className="rounded-xl bg-[rgb(245,245,247)] p-4 dark:bg-black/50">
                        <div className="mb-2 flex items-center justify-between">
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                            <Monitor className="h-3.5 w-3.5" /> Desktop Issues &amp; Telemetry
                          </span>
                          <span className="font-mono text-[11px] text-[#0000008f] dark:text-[#f5f5f7]/65">
                            LCP: {d.lighthouse?.lcpMs ?? 'Not Tested'}ms • TBT: {d.lighthouse?.tbtMs ?? 'Not Tested'}ms
                          </span>
                        </div>
                        <div className="mb-3 flex flex-wrap gap-1.5 text-[11px]">
                          <span className="rounded-full bg-white px-2.5 py-0.5 font-mono dark:bg-[#1d1d1f]">
                            JS Errors: {d.stability?.jsErrors ?? '—'}
                          </span>
                          <span className="rounded-full bg-white px-2.5 py-0.5 font-mono dark:bg-[#1d1d1f]">
                            Broken Imgs: {d.stability?.brokenImages ?? '—'}
                          </span>
                          <span className="rounded-full bg-white px-2.5 py-0.5 font-mono dark:bg-[#1d1d1f]">
                            axe Violations: {d.axe?.violationsCount ?? '—'}
                          </span>
                        </div>
                        {dIssues.length > 0 ? (
                          <ul className="mb-3 list-disc space-y-1 pl-4 text-xs text-rose-700 dark:text-rose-300">
                            {dIssues.map((iss, i) => (
                              <li key={i}>{iss}</li>
                            ))}
                          </ul>
                        ) : (
                          <p className="mb-3 text-xs text-emerald-700 dark:text-emerald-400">No major desktop geometry issues detected.</p>
                        )}
                        {site.screenshots?.desktopUrl && (
                          <img
                            src={site.screenshots.desktopUrl}
                            alt="Desktop evidence"
                            className="h-36 w-full rounded-lg border border-black/[0.08] object-cover object-top dark:border-white/[0.1]"
                          />
                        )}
                      </div>

                      {/* Mobile Technical Issues + Evidence */}
                      <div className="rounded-xl bg-[rgb(245,245,247)] p-4 dark:bg-black/50">
                        <div className="mb-2 flex items-center justify-between">
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                            <Smartphone className="h-3.5 w-3.5" /> Mobile Issues &amp; Telemetry
                          </span>
                          <span className="font-mono text-[11px] text-[#0000008f] dark:text-[#f5f5f7]/65">
                            LCP: {m.lighthouse?.lcpMs ?? 'Not Tested'}ms • TBT: {m.lighthouse?.tbtMs ?? 'Not Tested'}ms
                          </span>
                        </div>
                        <div className="mb-3 flex flex-wrap gap-1.5 text-[11px]">
                          <span className="rounded-full bg-white px-2.5 py-0.5 font-mono dark:bg-[#1d1d1f]">
                            Touch &lt;40px: {m.navigation?.smallTouchTargets ?? '—'}
                          </span>
                          <span className="rounded-full bg-white px-2.5 py-0.5 font-mono dark:bg-[#1d1d1f]">
                            Small Font: {m.layout?.smallFontCount ?? '—'}
                          </span>
                          <span className="rounded-full bg-white px-2.5 py-0.5 font-mono dark:bg-[#1d1d1f]">
                            Overlaps: {m.layout?.overlappingComponents ?? '—'}
                          </span>
                          <span className="rounded-full bg-white px-2.5 py-0.5 font-mono dark:bg-[#1d1d1f]">
                            Overflow: {m.responsiveness?.mobileOverflowPx ?? '—'}px
                          </span>
                        </div>
                        {mIssues.length > 0 ? (
                          <ul className="mb-3 list-disc space-y-1 pl-4 text-xs text-rose-700 dark:text-rose-300">
                            {mIssues.map((iss, i) => (
                              <li key={i}>{iss}</li>
                            ))}
                          </ul>
                        ) : (
                          <p className="mb-3 text-xs text-emerald-700 dark:text-emerald-400">No major mobile layout or touch issues detected.</p>
                        )}
                        {site.screenshots?.mobileUrl && (
                          <img
                            src={site.screenshots.mobileUrl}
                            alt="Mobile evidence"
                            className="mx-auto h-36 rounded-lg border border-black/[0.08] object-cover object-top dark:border-white/[0.1]"
                          />
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* TAB 6: AI RECOMMENDATIONS */}
          {activeTab === 'ai' && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              {rankedSites.map((site) => {
                const dAi = site.aiEvaluation?.desktop || {};
                const mAi = site.aiEvaluation?.mobile || {};
                return (
                  <div
                    key={site.slot}
                    className="rounded-2xl border border-black/[0.08] bg-white p-5 shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f]"
                  >
                    <div className="mb-3 flex items-center justify-between border-b border-black/[0.06] pb-3 dark:border-white/[0.08]">
                      <div>
                        <h3 className="text-sm font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                          Website {site.slot} — {site.developerLabel}
                        </h3>
                        <p className="text-[11px] text-[#0000008f] dark:text-[#f5f5f7]/60">
                          {dAi.provider || site.aiEvaluation?.provider || 'AI Audit'}
                        </p>
                      </div>
                      <ScoreBadge score={site.scores?.overall} size="sm" />
                    </div>

                    <div className="space-y-4 text-xs">
                      <div className="rounded-xl bg-[rgb(245,245,247)] p-3.5 dark:bg-black/50">
                        <div className="mb-1 flex items-center gap-1.5 font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                          <Monitor className="h-3.5 w-3.5 text-[#0071e3]" /> Desktop Critique &amp; Actions
                        </div>
                        <p className="text-[#0000008f] dark:text-[#f5f5f7]/75">{dAi.visualDesignSummary || site.aiEvaluation?.visualDesignSummary || 'Not Tested'}</p>
                        {Array.isArray(dAi.improvements) && dAi.improvements.length > 0 && (
                          <ul className="mt-2 list-disc space-y-1 pl-4 text-[#1d1d1f] dark:text-[#f5f5f7]/90">
                            {dAi.improvements.map((imp, idx) => (
                              <li key={idx}>{imp}</li>
                            ))}
                          </ul>
                        )}
                      </div>

                      <div className="rounded-xl bg-[rgb(245,245,247)] p-3.5 dark:bg-black/50">
                        <div className="mb-1 flex items-center gap-1.5 font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                          <Smartphone className="h-3.5 w-3.5 text-emerald-600" /> Mobile Critique &amp; Actions
                        </div>
                        <p className="text-[#0000008f] dark:text-[#f5f5f7]/75">{mAi.uxSummary || site.aiEvaluation?.uxSummary || 'Not Tested'}</p>
                        {Array.isArray(mAi.improvements) && mAi.improvements.length > 0 && (
                          <ul className="mt-2 list-disc space-y-1 pl-4 text-[#1d1d1f] dark:text-[#f5f5f7]/90">
                            {mAi.improvements.map((imp, idx) => (
                              <li key={idx}>{imp}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
