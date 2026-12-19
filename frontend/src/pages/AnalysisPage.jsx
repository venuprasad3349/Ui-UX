import React, { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Cpu, Activity, Sparkles, AlertTriangle, CheckCircle2, Monitor, Smartphone } from 'lucide-react';
import { useAuditDetail } from '../hooks/useAuditDetail';
import { PageHeader } from '../components/layout/PageHeader';
import { EmptyAuditState } from '../components/common/EmptyAuditState';
import { LoadingView } from '../components/common/LoadingView';
import { AuditProgressPanel } from '../components/common/AuditProgressPanel';
import { ProgressBar } from '../components/common/ProgressBar';
import { ScoreBadge } from '../components/common/ScoreBadge';
import { resolveSiteWeightList } from '../utils/scoring';

export function AnalysisPage() {
  const { id } = useParams();
  const {
    audit,
    progress,
    sseConnected,
    loading,
    actionLoading,
    error,
    triggerAnalysis,
    triggerRetryFailed,
  } = useAuditDetail(id);
  const [selectedSlot, setSelectedSlot] = useState('A');
  const [deviceTab, setDeviceTab] = useState('desktop');

  const sites = audit?.sites || [];
  const activeSite = sites.find((s) => s.slot === selectedSlot) || sites[0];

  const isMobile = deviceTab === 'mobile';
  const metrics =
    (isMobile ? activeSite?.objectiveMetrics?.mobile : activeSite?.objectiveMetrics?.desktop) ||
    activeSite?.objectiveMetrics ||
    {};
  const lh = metrics.lighthouse || {};
  const axe = metrics.axe || {};
  const resp = metrics.responsiveness || {};
  const nav = metrics.navigation || {};
  const layout = metrics.layout || {};
  const stab = metrics.stability || {};
  const ai =
    (isMobile ? activeSite?.aiEvaluation?.mobile : activeSite?.aiEvaluation?.desktop) ||
    activeSite?.aiEvaluation ||
    {};

  const deviceScores = isMobile ? activeSite?.scores?.mobile : activeSite?.scores?.desktop;
  const weightList = resolveSiteWeightList(activeSite ? [activeSite] : [], deviceTab);

  return (
    <div>
      <PageHeader
        title="UI/UX & Technical Analysis"
        subtitle="Independent Desktop (1440×900) and Mobile (390×844) telemetry separated from AI design judgments."
        actions={
          <>
            {audit && (
              <button
                type="button"
                onClick={triggerAnalysis}
                disabled={actionLoading}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#1d1d1f] px-4 py-2 text-xs font-semibold text-white hover:bg-black disabled:opacity-50 dark:bg-[#0071e3] dark:hover:bg-[#0077ed]"
              >
                <Cpu className="h-3.5 w-3.5" />
                {actionLoading ? 'Running Analysis...' : 'Run Full Analysis'}
              </button>
            )}
            {audit && (
              <Link
                to={`/audits/${audit.id}/compare`}
                className="rounded-full border border-black/[0.1] bg-white px-4 py-2 text-xs font-medium text-[#1d1d1f] hover:bg-black/[0.04] dark:border-white/[0.14] dark:bg-[#1d1d1f] dark:text-[#f5f5f7] dark:hover:bg-white/[0.08]"
              >
                Open Comparison Grid →
              </Link>
            )}
          </>
        }
      />

      {error && (
        <div className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Site Selector & Independent Device Toggle */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {sites.map((site) => (
            <button
              key={site.slot}
              type="button"
              onClick={() => setSelectedSlot(site.slot)}
              className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold transition ${
                activeSite?.slot === site.slot
                  ? 'border-[#1d1d1f] bg-[#1d1d1f] text-white dark:border-[#0071e3] dark:bg-[#0071e3]'
                  : 'border-black/[0.1] bg-white text-[#1d1d1f] hover:bg-black/[0.04] dark:border-white/[0.12] dark:bg-[#1d1d1f] dark:text-[#f5f5f7] dark:hover:bg-white/[0.08]'
              }`}
            >
              <span>Website {site.slot}</span>
              <span className="font-normal opacity-80">({site.developerLabel})</span>
              {typeof site.scores?.overall === 'number' && (
                <span className="rounded-full bg-white/20 px-1.5 py-0.5 font-mono text-[11px]">
                  {site.scores.overall}
                </span>
              )}
            </button>
          ))}
        </div>

        <div className="inline-flex rounded-full border border-black/[0.1] bg-white p-1 dark:border-white/[0.14] dark:bg-[#1d1d1f]">
          <button
            type="button"
            onClick={() => setDeviceTab('desktop')}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold ${
              deviceTab === 'desktop'
                ? 'bg-[#1d1d1f] text-white dark:bg-[#0071e3]'
                : 'text-[#0000008f] dark:text-[#f5f5f7]/65'
            }`}
          >
            <Monitor className="h-3.5 w-3.5" />
            Desktop ({activeSite?.scores?.desktop?.score ?? 'Not Tested'})
          </button>
          <button
            type="button"
            onClick={() => setDeviceTab('mobile')}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold ${
              deviceTab === 'mobile'
                ? 'bg-[#1d1d1f] text-white dark:bg-[#0071e3]'
                : 'text-[#0000008f] dark:text-[#f5f5f7]/65'
            }`}
          >
            <Smartphone className="h-3.5 w-3.5" />
            Mobile ({activeSite?.scores?.mobile?.score ?? 'Not Tested'})
          </button>
        </div>
      </div>

      {(actionLoading ||
        audit?.status === 'analyzing' ||
        audit?.status === 'capturing' ||
        progress?.outcome === 'partially_completed') &&
        progress && (
          <AuditProgressPanel
            progress={progress}
            sseConnected={sseConnected}
            onRetryFailed={triggerRetryFailed}
            retrying={actionLoading}
          />
        )}

      {loading ? (
        <LoadingView
          variant="analysis"
          title="Loading UI/UX & Technical Telemetry..."
          subtitle="Preparing independent desktop and mobile results."
        />
      ) : !activeSite ? (
        <EmptyAuditState title="No Analysis Data Yet" />
      ) : (
        <div className="space-y-6">
          {/* Device Breakdown Card */}
          <div className="rounded-2xl border border-black/[0.08] bg-white p-5 shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f]">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {activeSite.developerLabel} — {isMobile ? 'Mobile (390×844)' : 'Desktop (1440×900)'} Breakdown
                </h2>
                <p className="text-xs text-[#0000008f] dark:text-[#f5f5f7]/60">{activeSite.url}</p>
              </div>
              <ScoreBadge score={deviceScores?.score ?? null} size="lg" />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {weightList.map((cat) => (
                <ProgressBar
                  key={cat.key}
                  label={cat.label}
                  score={deviceScores?.[cat.key]}
                  weightPercent={cat.percent}
                />
              ))}
            </div>
          </div>

          {/* Two-Column Split: Objective Telemetry vs AI Design Judgments */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="space-y-5 rounded-2xl border border-black/[0.08] bg-white p-5 shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f]">
              <div className="flex items-center gap-2 border-b border-black/[0.06] pb-3 dark:border-white/[0.08]">
                <Activity className="h-4 w-4 text-[#0071e3] dark:text-[#2997ff]" />
                <div>
                  <h3 className="text-sm font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    {isMobile ? 'Mobile' : 'Desktop'} Technical Telemetry
                  </h3>
                  <p className="text-[11px] text-[#0000008f] dark:text-[#f5f5f7]/60">
                    Google Lighthouse, axe-core &amp; Playwright {isMobile ? '390×844' : '1440×900'} instrumentation
                  </p>
                </div>
              </div>

              <div>
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#0000008f] dark:text-[#f5f5f7]/60">
                  Performance ({isMobile ? '5%' : '15%'} weight)
                </h4>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  <div className="rounded-xl bg-[rgb(245,245,247)] p-3 dark:bg-black/60">
                    <div className="text-[11px] text-[#0000008f] dark:text-[#f5f5f7]/60">LCP</div>
                    <div className="mt-0.5 font-mono text-sm font-semibold">{lh.lcpMs ?? 'Not Tested'} ms</div>
                  </div>
                  <div className="rounded-xl bg-[rgb(245,245,247)] p-3 dark:bg-black/60">
                    <div className="text-[11px] text-[#0000008f] dark:text-[#f5f5f7]/60">CLS</div>
                    <div className="mt-0.5 font-mono text-sm font-semibold">{lh.cls ?? 'Not Tested'}</div>
                  </div>
                  <div className="rounded-xl bg-[rgb(245,245,247)] p-3 dark:bg-black/60">
                    <div className="text-[11px] text-[#0000008f] dark:text-[#f5f5f7]/60">INP</div>
                    <div className="mt-0.5 font-mono text-sm font-semibold">{lh.inpMs ?? 'Not Tested'} ms</div>
                  </div>
                  <div className="rounded-xl bg-[rgb(245,245,247)] p-3 dark:bg-black/60">
                    <div className="text-[11px] text-[#0000008f] dark:text-[#f5f5f7]/60">TBT</div>
                    <div className="mt-0.5 font-mono text-sm font-semibold">{lh.tbtMs ?? 'Not Tested'} ms</div>
                  </div>
                </div>
              </div>

              <div>
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#0000008f] dark:text-[#f5f5f7]/60">
                  Accessibility (10% — axe-core {deviceTab})
                </h4>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  <div className="rounded-xl bg-[rgb(245,245,247)] p-3 dark:bg-black/60">
                    <div className="text-[11px] text-[#0000008f] dark:text-[#f5f5f7]/60">Violations</div>
                    <div className="mt-0.5 font-mono text-sm font-semibold">{axe.violationsCount ?? '—'}</div>
                  </div>
                  <div className="rounded-xl bg-[rgb(245,245,247)] p-3 dark:bg-black/60">
                    <div className="text-[11px] text-[#0000008f] dark:text-[#f5f5f7]/60">Contrast</div>
                    <div className="mt-0.5 font-mono text-sm font-semibold">{axe.contrastIssues ?? '—'}</div>
                  </div>
                  <div className="rounded-xl bg-[rgb(245,245,247)] p-3 dark:bg-black/60">
                    <div className="text-[11px] text-[#0000008f] dark:text-[#f5f5f7]/60">Missing Labels</div>
                    <div className="mt-0.5 font-mono text-sm font-semibold">{axe.missingLabels ?? '—'}</div>
                  </div>
                  <div className="rounded-xl bg-[rgb(245,245,247)] p-3 dark:bg-black/60">
                    <div className="text-[11px] text-[#0000008f] dark:text-[#f5f5f7]/60">Missing Alt</div>
                    <div className="mt-0.5 font-mono text-sm font-semibold">{axe.missingAltText ?? '—'}</div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#0000008f] dark:text-[#f5f5f7]/60">
                    {isMobile ? 'Mobile Specific Checks' : 'Desktop Geometry Checks'}
                  </h4>
                  <div className="space-y-1.5 rounded-xl bg-[rgb(245,245,247)] p-3 text-xs dark:bg-black/60">
                    {isMobile ? (
                      <>
                        <div className="flex justify-between"><span className="text-[#0000008f] dark:text-[#f5f5f7]/65">Overflow @390 / @360</span><span className="font-mono font-semibold">{resp.mobileOverflowPx ?? 0} / {resp.smallMobileOverflowPx ?? 0} px</span></div>
                        <div className="flex justify-between"><span className="text-[#0000008f] dark:text-[#f5f5f7]/65">Small Touch Targets</span><span className="font-mono font-semibold">{nav.smallTouchTargets ?? 0}</span></div>
                        <div className="flex justify-between"><span className="text-[#0000008f] dark:text-[#f5f5f7]/65">Small Fonts (&lt;12px)</span><span className="font-mono font-semibold">{layout.smallFontCount ?? 0}</span></div>
                        <div className="flex justify-between"><span className="text-[#0000008f] dark:text-[#f5f5f7]/65">Overlapping Controls</span><span className="font-mono font-semibold">{layout.overlappingComponents ?? 0}</span></div>
                      </>
                    ) : (
                      <>
                        <div className="flex justify-between"><span className="text-[#0000008f] dark:text-[#f5f5f7]/65">Overflow @1440 / @1024</span><span className="font-mono font-semibold">{resp.desktopOverflowPx ?? 0} / {resp.laptopOverflowPx ?? 0} px</span></div>
                        <div className="flex justify-between"><span className="text-[#0000008f] dark:text-[#f5f5f7]/65">Broken Grids</span><span className="font-mono font-semibold">{layout.brokenGridLayouts ?? 0}</span></div>
                        <div className="flex justify-between"><span className="text-[#0000008f] dark:text-[#f5f5f7]/65">Misaligned Items</span><span className="font-mono font-semibold">{layout.improperAlignmentCount ?? 0}</span></div>
                        <div className="flex justify-between"><span className="text-[#0000008f] dark:text-[#f5f5f7]/65">Hierarchy Weak</span><span className="font-mono font-semibold">{layout.poorVisualHierarchy ? 'Yes' : 'No'}</span></div>
                      </>
                    )}
                  </div>
                </div>

                <div>
                  <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#0000008f] dark:text-[#f5f5f7]/60">
                    Stability (5%)
                  </h4>
                  <div className="space-y-1.5 rounded-xl bg-[rgb(245,245,247)] p-3 text-xs dark:bg-black/60">
                    <div className="flex justify-between"><span className="text-[#0000008f] dark:text-[#f5f5f7]/65">JS Errors</span><span className="font-mono font-semibold">{stab.jsErrors ?? 0}</span></div>
                    <div className="flex justify-between"><span className="text-[#0000008f] dark:text-[#f5f5f7]/65">Broken Images</span><span className="font-mono font-semibold">{stab.brokenImages ?? 0}</span></div>
                    <div className="flex justify-between"><span className="text-[#0000008f] dark:text-[#f5f5f7]/65">Failed Requests</span><span className="font-mono font-semibold">{stab.failedRequests ?? 0}</span></div>
                    <div className="flex justify-between"><span className="text-[#0000008f] dark:text-[#f5f5f7]/65">Load Time</span><span className="font-mono font-semibold">{metrics.loadingTimeMs ?? '—'} ms</span></div>
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-5 rounded-2xl border border-black/[0.08] bg-white p-5 shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f]">
              <div className="flex items-center justify-between border-b border-black/[0.06] pb-3 dark:border-white/[0.08]">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-[#0071e3] dark:text-[#2997ff]" />
                  <div>
                    <h3 className="text-sm font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                      {isMobile ? 'Mobile' : 'Desktop'} AI Design &amp; UX Evaluation
                    </h3>
                    <p className="text-[11px] text-[#0000008f] dark:text-[#f5f5f7]/60">
                      Grounded in {deviceTab} screenshot + {deviceTab} telemetry
                    </p>
                  </div>
                </div>
                {ai.provider && (
                  <span className="rounded-full bg-[#0071e3]/10 px-2.5 py-1 font-mono text-[10px] font-medium text-[#0071e3] dark:text-[#2997ff]">
                    {ai.provider}
                  </span>
                )}
              </div>

              <div className="space-y-3 text-xs leading-relaxed text-[#0000008f] dark:text-[#f5f5f7]/75">
                <div className="rounded-xl bg-[rgb(245,245,247)] p-3 dark:bg-black/60">
                  <div className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">Visual Design</div>
                  <p className="mt-1">{ai.visualDesignSummary || 'Not Tested'}</p>
                </div>
                <div className="rounded-xl bg-[rgb(245,245,247)] p-3 dark:bg-black/60">
                  <div className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">User Experience (UX)</div>
                  <p className="mt-1">{ai.uxSummary || 'Not Tested'}</p>
                </div>
                <div className="rounded-xl bg-[rgb(245,245,247)] p-3 dark:bg-black/60">
                  <div className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">Layout &amp; Navigation</div>
                  <p className="mt-1">{ai.layoutConsistencySummary || 'Not Tested'}</p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Strengths
                  </h4>
                  <ul className="space-y-1.5 text-xs text-[#1d1d1f]/80 dark:text-[#f5f5f7]/80">
                    {(ai.strengths || []).map((item, idx) => (
                      <li key={idx} className="rounded-xl bg-emerald-500/10 px-3 py-2">{item}</li>
                    ))}
                  </ul>
                </div>

                <div>
                  <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-rose-700 dark:text-rose-400">
                    <AlertTriangle className="h-3.5 w-3.5" /> Weaknesses
                  </h4>
                  <ul className="space-y-1.5 text-xs text-[#1d1d1f]/80 dark:text-[#f5f5f7]/80">
                    {(ai.weaknesses || []).map((item, idx) => (
                      <li key={idx} className="rounded-xl bg-rose-500/10 px-3 py-2">{item}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
