import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Trophy, Download, CheckCircle2, AlertTriangle, Sparkles, Wrench, Loader2 } from 'lucide-react';
import { useAuditDetail } from '../hooks/useAuditDetail';
import { PageHeader } from '../components/layout/PageHeader';
import { EmptyAuditState } from '../components/common/EmptyAuditState';
import { LoadingView } from '../components/common/LoadingView';
import { ScoreBadge } from '../components/common/ScoreBadge';
import { getScoreTier, resolveSiteWeightList } from '../utils/scoring';
import { auditsApi } from '../api/auditsApi';

function AnimatedNumber({ value, decimals = 1 }) {
  const target = Number(value);
  const isValid = value !== null && value !== undefined && !Number.isNaN(target);
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    if (!isValid) return;
    let rafId;
    const duration = 650;
    const start = performance.now();

    const step = (now) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(target * eased);
      if (progress < 1) {
        rafId = requestAnimationFrame(step);
      }
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [target, isValid]);

  if (!isValid) return '—';
  return decimals === 0 ? Math.round(display) : display.toFixed(decimals);
}

function AnimatedCellBar({ score }) {
  const [mounted, setMounted] = useState(false);
  const tier = getScoreTier(score);
  const width = Math.max(0, Math.min(100, Number(score ?? 0)));

  useEffect(() => {
    const id = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(id);
  }, []);

  return (
    <div className="mx-auto flex w-16 flex-col items-center gap-1">
      <span className={`font-mono text-xs font-semibold ${tier.textClass}`}>
        {score ?? '—'}
      </span>
      <div className="h-1 w-full overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.1]">
        <div
          className={`h-full rounded-full transition-all duration-700 ease-out ${tier.barClass}`}
          style={{ width: mounted ? `${width}%` : '0%' }}
        />
      </div>
    </div>
  );
}

export function ReportPage() {
  const { id } = useParams();
  const { audit, loading, error } = useAuditDetail(id);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const sites = audit?.sites || [];
  const rankedSites = [...sites].sort((a, b) => (b?.scores?.overall ?? -1) - (a?.scores?.overall ?? -1));
  const report = audit?.report || {};
  const winner = rankedSites[0];
  const activeWeights = resolveSiteWeightList(sites, 'overall');

  const handleDownloadPdf = async () => {
    if (!audit) {
      window.print();
      return;
    }
    setDownloadingPdf(true);
    try {
      const response = await fetch(auditsApi.getPdfDownloadUrl(audit.id));
      if (!response.ok) throw new Error('Failed to generate PDF report');
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `panna-design-report-${audit.id.slice(0, 8)}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      window.open(auditsApi.getPdfDownloadUrl(audit.id), '_blank', 'noopener,noreferrer');
    } finally {
      setDownloadingPdf(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Final UI/UX Comparison Report"
        subtitle={audit ? `${audit.title} — Executive winner summary, strengths, weaknesses & remediation roadmap` : 'Loading report...'}
        actions={
          audit && (
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={downloadingPdf}
              className="inline-flex items-center gap-2 rounded-full bg-[#1d1d1f] px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-black disabled:opacity-60 dark:bg-[#0071e3] dark:hover:bg-[#0077ed]"
            >
              {downloadingPdf ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              {downloadingPdf ? 'Generating PDF...' : 'Download PDF Report'}
            </button>
          )
        }
      />

      {error && (
        <div className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
          {error}
        </div>
      )}

      {loading ? (
        <LoadingView
          variant="report"
          title="Preparing Final UI/UX Comparison Report..."
          subtitle="Compiling developer rankings, 8-parameter scores, strengths, weaknesses, and recommendations."
        />
      ) : !audit ? (
        <EmptyAuditState title="No Evaluation Report Yet" />
      ) : (
        <div className="space-y-6">
          {/* 1. Overall Winner Banner */}
          <div
            style={{ animationDelay: '0ms' }}
            className="animate-apple-enter apple-card-hover relative overflow-hidden rounded-2xl border border-emerald-500/35 bg-gradient-to-br from-emerald-50/90 via-white to-emerald-50/40 p-6 shadow-card dark:border-emerald-500/35 dark:from-emerald-950/35 dark:via-[#1d1d1f] dark:to-[#1d1d1f]"
          >
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div className="flex items-start gap-3.5">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-md shadow-emerald-600/20">
                  <Trophy className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                    1. Overall Winner
                  </div>
                  <h2 className="mt-0.5 text-xl font-bold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    {report.winnerDeveloper || winner?.developerLabel || 'Pending Analysis'}
                  </h2>
                  <p className="mt-0.5 text-xs text-[#0000008f] dark:text-[#f5f5f7]/65">{winner?.url}</p>
                </div>
              </div>
              {winner?.scores?.overall !== undefined && (
                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <div className="text-[11px] font-medium text-[#0000008f] dark:text-[#f5f5f7]/60">Overall Score</div>
                    <div className="font-mono text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                      <AnimatedNumber value={winner.scores.overall} decimals={1} />
                      <span className="ml-1 text-xs font-normal opacity-70">/ 100</span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {Array.isArray(report.winnerReasons) && report.winnerReasons.length > 0 && (
              <ul className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {report.winnerReasons.map((reason, idx) => (
                  <li
                    key={idx}
                    style={{ animationDelay: `${100 + idx * 70}ms` }}
                    className="animate-apple-enter apple-card-hover flex items-start gap-2 rounded-xl border border-black/[0.05] bg-white/90 px-3.5 py-2.5 text-xs text-[#1d1d1f] dark:border-white/[0.08] dark:bg-black/45 dark:text-[#f5f5f7]"
                  >
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    <span>{reason}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* 2 & 3. Developer Ranking & Animated Score Matrix */}
          <div
            style={{ animationDelay: '90ms' }}
            className="animate-apple-enter overflow-hidden rounded-2xl border border-black/[0.08] bg-white shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f]"
          >
            <div className="border-b border-black/[0.08] px-5 py-4 dark:border-white/[0.1]">
              <h3 className="text-sm font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                2. Developer Ranking &amp; 3. Individual Website Scores
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-black/[0.08] bg-[rgb(245,245,247)] text-[#0000008f] dark:border-white/[0.1] dark:bg-black/40 dark:text-[#f5f5f7]/60">
                  <tr>
                    <th className="px-4 py-3">Rank</th>
                    <th className="px-4 py-3">Developer / Website</th>
                    <th className="px-2.5 py-3 text-center">Desktop (40%)</th>
                    <th className="px-2.5 py-3 text-center">Mobile (60%)</th>
                    {activeWeights.map((cat) => (
                      <th key={cat.key} className="whitespace-nowrap px-2.5 py-3 text-center">
                        {cat.shortLabel}
                      </th>
                    ))}
                    <th className="px-4 py-3 text-right">Overall</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.06] dark:divide-white/[0.08]">
                  {rankedSites.map((site, idx) => (
                    <tr
                      key={site.slot}
                      className="transition-colors duration-200 hover:bg-[rgb(245,245,247)]/80 dark:hover:bg-white/[0.04]"
                    >
                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-flex h-6 w-6 items-center justify-center rounded-full font-mono text-xs font-bold ${
                            idx === 0
                              ? 'bg-emerald-600 text-white'
                              : 'bg-[rgb(245,245,247)] text-[#1d1d1f] dark:bg-white/[0.1] dark:text-[#f5f5f7]'
                          }`}
                        >
                          {idx + 1}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">{site.developerLabel}</div>
                        <div className="text-[11px] text-[#0000008f] dark:text-[#f5f5f7]/55">{site.url}</div>
                      </td>
                      <td className="px-2.5 py-3.5 text-center">
                        <AnimatedCellBar score={site.scores?.desktop?.score} />
                      </td>
                      <td className="px-2.5 py-3.5 text-center">
                        <AnimatedCellBar score={site.scores?.mobile?.score} />
                      </td>
                      {activeWeights.map((cat) => (
                        <td key={cat.key} className="px-2.5 py-3.5 text-center">
                          <AnimatedCellBar score={site.scores?.[cat.key]} />
                        </td>
                      ))}
                      <td className="px-4 py-3.5 text-right">
                        <ScoreBadge score={site.scores?.overall} size="sm" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* 4. AI Category-Wise Comparative Evaluation Grid */}
          {report.aiSummary && (
            <div
              style={{ animationDelay: '160ms' }}
              className="animate-apple-enter rounded-2xl border border-black/[0.08] bg-white p-5 shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f]"
            >
              <div className="mb-4 flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#0071e3] dark:text-[#2997ff]" />
                <h3 className="text-sm font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  4. AI Comparative Highlights Across Dimensions
                </h3>
              </div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                {[
                  { label: 'Best Visual Design & Creativity', value: report.aiSummary.bestVisualDesign },
                  { label: 'Best User Experience (UX)', value: report.aiSummary.bestUx },
                  { label: 'Best Layout & Consistency', value: report.aiSummary.bestLayoutConsistency },
                  { label: 'Best Responsive Design', value: report.aiSummary.bestMobileResponsiveness },
                  { label: 'Best Navigation & Functionality', value: report.aiSummary.bestNavigation },
                  { label: 'Needs Most Improvement', value: report.aiSummary.needsMostImprovement },
                ].map((item, idx) => (
                  <div
                    key={item.label}
                    style={{ animationDelay: `${200 + idx * 60}ms` }}
                    className="animate-apple-enter apple-card-hover group rounded-xl border border-black/[0.06] bg-[rgb(245,245,247)] p-4 hover:border-[#0071e3]/35 dark:border-white/[0.08] dark:bg-black/50 dark:hover:border-[#2997ff]/40"
                  >
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-[#0000008f] transition-colors group-hover:text-[#0071e3] dark:text-[#f5f5f7]/60 dark:group-hover:text-[#2997ff]">
                      {item.label}
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#1d1d1f] dark:text-[#f5f5f7]/85">
                      {item.value || '—'}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 5, 6, 7, 8. Per-Site Strengths, Weaknesses, Improvements & Technical Issues Grid */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {rankedSites.map((site, idx) => {
              const ai = site.aiEvaluation || {};
              const stab = site.objectiveMetrics?.stability || {};
              const resp = site.objectiveMetrics?.responsiveness || {};
              const axe = site.objectiveMetrics?.axe || {};
              return (
                <div
                  key={site.slot}
                  style={{ animationDelay: `${240 + idx * 80}ms` }}
                  className="animate-apple-enter apple-card-hover rounded-2xl border border-black/[0.08] bg-white p-5 shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f]"
                >
                  <div className="mb-3 flex items-center justify-between border-b border-black/[0.06] pb-3 dark:border-white/[0.08]">
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`inline-flex h-7 w-7 items-center justify-center rounded-lg text-xs font-bold ${
                          idx === 0
                            ? 'bg-emerald-600 text-white'
                            : 'bg-[#1d1d1f] text-white dark:bg-white/[0.12] dark:text-[#f5f5f7]'
                        }`}
                      >
                        {site.slot}
                      </span>
                      <div>
                        <h4 className="text-sm font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                          {site.developerLabel}
                        </h4>
                        <p className="text-[11px] text-[#0000008f] dark:text-[#f5f5f7]/55">{site.url}</p>
                      </div>
                    </div>
                    <ScoreBadge score={site.scores?.overall} size="sm" />
                  </div>

                  {/* Mini animated score pill grid */}
                  <div className="mb-4 grid grid-cols-4 gap-1.5">
                    {activeWeights.map((cat) => {
                      const val = site.scores?.[cat.key];
                      const tier = getScoreTier(val);
                      return (
                        <div
                          key={cat.key}
                          className="rounded-lg bg-[rgb(245,245,247)] px-2 py-1.5 text-center dark:bg-black/50"
                        >
                          <div className="truncate text-[10px] text-[#0000008f] dark:text-[#f5f5f7]/55">
                            {cat.shortLabel}
                          </div>
                          <div className={`font-mono text-xs font-semibold ${tier.textClass}`}>
                            {val ?? '—'}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="space-y-3 text-xs">
                    <div>
                      <div className="mb-1 flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="h-3.5 w-3.5" /> 5. Strengths
                      </div>
                      <ul className="list-disc space-y-1 pl-5 text-[#0000008f] dark:text-[#f5f5f7]/80">
                        {(ai.strengths || ['Pending']).map((s, i) => <li key={i}>{s}</li>)}
                      </ul>
                    </div>

                    <div>
                      <div className="mb-1 flex items-center gap-1 font-semibold text-rose-700 dark:text-rose-400">
                        <AlertTriangle className="h-3.5 w-3.5" /> 6. Weaknesses
                      </div>
                      <ul className="list-disc space-y-1 pl-5 text-[#0000008f] dark:text-[#f5f5f7]/80">
                        {(ai.weaknesses || ['Pending']).map((w, i) => <li key={i}>{w}</li>)}
                      </ul>
                    </div>

                    <div>
                      <div className="mb-1 flex items-center gap-1 font-semibold text-[#0071e3] dark:text-[#2997ff]">
                        <Wrench className="h-3.5 w-3.5" /> 7. UI/UX Improvement Suggestions
                      </div>
                      <ul className="list-disc space-y-1 pl-5 text-[#0000008f] dark:text-[#f5f5f7]/80">
                        {(ai.improvements || ['Pending']).map((imp, i) => <li key={i}>{imp}</li>)}
                      </ul>
                    </div>

                    <div className="rounded-xl bg-[rgb(245,245,247)] p-3 dark:bg-black/60">
                      <div className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">8. Technical Issues Summary</div>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {[
                          { label: 'JS Errors', val: stab.jsErrors ?? 0 },
                          { label: 'Broken Imgs', val: stab.brokenImages ?? 0 },
                          { label: 'Failed Reqs', val: stab.failedRequests ?? 0 },
                          { label: 'Mobile Overflow', val: `${resp.mobileOverflowPx ?? 0}px` },
                          { label: 'axe Violations', val: axe.violationsCount ?? 0 },
                        ].map((chip) => (
                          <span
                            key={chip.label}
                            className="rounded-full border border-black/[0.06] bg-white px-2.5 py-0.5 font-mono text-[11px] text-[#1d1d1f] dark:border-white/[0.1] dark:bg-[#1d1d1f] dark:text-[#f5f5f7]"
                          >
                            {chip.label}: {chip.val}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* 9. Final Recommendation */}
          <div
            style={{ animationDelay: '340ms' }}
            className="animate-apple-enter apple-card-hover rounded-2xl border border-black/[0.08] border-l-4 border-l-[#0071e3] bg-white p-5 shadow-card dark:border-white/[0.12] dark:border-l-[#2997ff] dark:bg-[#1d1d1f]"
          >
            <h3 className="text-sm font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">9. Final Recommendation</h3>
            <p className="mt-2 text-sm leading-relaxed text-[#0000008f] dark:text-[#f5f5f7]/80">
              {report.finalRecommendation || 'Complete analysis to generate final engineering and design recommendations.'}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
