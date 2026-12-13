import React from 'react';
import { Link } from 'react-router-dom';
import { X, Trophy, ExternalLink, ArrowRight, Globe, FileCheck2, Gauge } from 'lucide-react';
import { CATEGORY_WEIGHTS } from '../../utils/scoring';
import { ProgressBar } from '../common/ProgressBar';
import { ScoreBadge } from '../common/ScoreBadge';
import { StatusBadge } from '../common/StatusBadge';

export function KpiDetailModal({ activeKey, onClose, audits = [], stats }) {
  if (!activeKey) return null;

  const allSites = audits.flatMap((audit) =>
    (audit.sites || []).map((site) => ({
      ...site,
      auditId: audit.id,
      auditTitle: audit.title,
      createdAt: audit.createdAt,
    }))
  );

  const completedAudits = audits.filter((a) => a.status === 'completed');
  const completedSites = allSites.filter(
    (s) => s.status === 'completed' && typeof s.scores?.overall === 'number'
  );

  const topSite = [...completedSites].sort(
    (a, b) => (b.scores?.overall ?? -1) - (a.scores?.overall ?? -1)
  )[0];

  const categoryAverages = CATEGORY_WEIGHTS.map((cat) => {
    const vals = completedSites
      .map((s) => s.scores?.[cat.key])
      .filter((v) => typeof v === 'number');
    const avg = vals.length > 0 ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10 : null;
    return { ...cat, avg };
  });

  const titles = {
    websites: {
      title: 'Analyzed Websites Directory',
      subtitle: `${allSites.length} website submission(s) across ${audits.length} audit(s)`,
      icon: Globe,
    },
    reports: {
      title: 'Completed Comparison Reports',
      subtitle: `${completedAudits.length} completed report(s) ready to inspect or export as PDF`,
      icon: FileCheck2,
    },
    best: {
      title: 'Best-Performing Website Spotlight',
      subtitle: topSite ? `${topSite.developerLabel} — ${topSite.url}` : 'No completed audits yet',
      icon: Trophy,
    },
    average: {
      title: '8-Parameter UI/UX Benchmark Averages',
      subtitle: `Computed across ${completedSites.length} completed website evaluation(s)`,
      icon: Gauge,
    },
  };

  const meta = titles[activeKey] || titles.websites;
  const Icon = meta.icon;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-md"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-apple-enter flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-black/[0.1] bg-white shadow-2xl dark:border-white/[0.15] dark:bg-[#1d1d1f]"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-black/[0.08] px-6 py-4 dark:border-white/[0.1]">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[rgb(245,245,247)] text-[#1d1d1f] dark:bg-white/[0.1] dark:text-[#f5f5f7]">
              <Icon className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">{meta.title}</h3>
              <p className="text-xs text-[#0000008f] dark:text-[#f5f5f7]/60">{meta.subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close detail modal"
            className="rounded-full p-2 text-[#0000008f] transition hover:bg-black/[0.06] dark:text-[#f5f5f7]/70 dark:hover:bg-white/[0.1]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto bg-[rgb(245,245,247)] p-6 dark:bg-black/50">
          {activeKey === 'websites' && (
            <div className="space-y-3">
              {allSites.length === 0 ? (
                <p className="py-10 text-center text-xs text-[#0000008f] dark:text-[#f5f5f7]/60">
                  No websites analyzed yet.
                </p>
              ) : (
                allSites.map((site, idx) => (
                  <div
                    key={`${site.id}-${idx}`}
                    style={{ animationDelay: `${idx * 45}ms` }}
                    className="animate-apple-enter flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-black/[0.08] bg-white p-4 shadow-card dark:border-white/[0.1] dark:bg-[#1d1d1f]"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      {site.screenshots?.desktopUrl ? (
                        <img
                          src={site.screenshots.desktopUrl}
                          alt={site.developerLabel}
                          className="h-12 w-20 shrink-0 rounded-lg border border-black/[0.08] object-cover object-top dark:border-white/[0.1]"
                        />
                      ) : (
                        <div className="flex h-12 w-20 shrink-0 items-center justify-center rounded-lg bg-[rgb(245,245,247)] text-[10px] text-[#0000008f] dark:bg-black/50 dark:text-[#f5f5f7]/50">
                          No Preview
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-sm font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                            {site.developerLabel}
                          </span>
                          <StatusBadge status={site.status} />
                        </div>
                        <a
                          href={site.url}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-0.5 inline-flex items-center gap-1 truncate font-mono text-[11px] text-[#0071e3] hover:underline dark:text-[#2997ff]"
                        >
                          {site.url}
                          <ExternalLink className="h-3 w-3 shrink-0" />
                        </a>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5">
                      <ScoreBadge score={site.scores?.overall} size="sm" />
                      <Link
                        to={`/audits/${site.auditId}/analysis`}
                        onClick={onClose}
                        className="inline-flex items-center gap-1 rounded-full bg-[#1d1d1f] px-3 py-1.5 text-xs font-medium text-white hover:bg-black dark:bg-[#0071e3]"
                      >
                        Inspect <ArrowRight className="h-3 w-3" />
                      </Link>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {activeKey === 'reports' && (
            <div className="space-y-3">
              {completedAudits.length === 0 ? (
                <p className="py-10 text-center text-xs text-[#0000008f] dark:text-[#f5f5f7]/60">
                  No completed comparison reports yet.
                </p>
              ) : (
                completedAudits.map((audit, idx) => {
                  const winner = [...(audit.sites || [])].sort(
                    (a, b) => (b.scores?.overall ?? -1) - (a.scores?.overall ?? -1)
                  )[0];
                  return (
                    <div
                      key={audit.id}
                      style={{ animationDelay: `${idx * 50}ms` }}
                      className="animate-apple-enter flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-black/[0.08] bg-white p-4 shadow-card dark:border-white/[0.1] dark:bg-[#1d1d1f]"
                    >
                      <div>
                        <div className="text-sm font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                          {audit.title}
                        </div>
                        <div className="mt-0.5 text-xs text-[#0000008f] dark:text-[#f5f5f7]/60">
                          Winner: <strong className="text-[#1d1d1f] dark:text-[#f5f5f7]">{winner?.developerLabel || '—'}</strong> •{' '}
                          {new Date(audit.createdAt).toLocaleString()}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <ScoreBadge score={winner?.scores?.overall} size="sm" />
                        <Link
                          to={`/audits/${audit.id}/report`}
                          onClick={onClose}
                          className="inline-flex items-center gap-1 rounded-full bg-[#1d1d1f] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-black dark:bg-[#0071e3]"
                        >
                          Open Report <ArrowRight className="h-3 w-3" />
                        </Link>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {activeKey === 'best' && (
            topSite ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-500/30 bg-white p-4 shadow-card dark:bg-[#1d1d1f]">
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-wide text-emerald-600 dark:text-emerald-400">
                      Highest Overall Weighted Score
                    </div>
                    <div className="mt-0.5 text-lg font-bold text-[#1d1d1f] dark:text-[#f5f5f7]">
                      {topSite.developerLabel}
                    </div>
                    <div className="font-mono text-xs text-[#0000008f] dark:text-[#f5f5f7]/60">{topSite.url}</div>
                  </div>
                  <ScoreBadge score={topSite.scores?.overall} size="lg" />
                </div>

                {(topSite.screenshots?.desktopUrl || topSite.screenshots?.mobileUrl) && (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    {topSite.screenshots?.desktopUrl && (
                      <div className="overflow-hidden rounded-2xl border border-black/[0.08] bg-white p-2.5 sm:col-span-2 dark:border-white/[0.1] dark:bg-[#1d1d1f]">
                        <div className="mb-1.5 text-[11px] font-medium text-[#0000008f] dark:text-[#f5f5f7]/60">
                          1440px Desktop Capture
                        </div>
                        <img
                          src={topSite.screenshots.desktopUrl}
                          alt="Best desktop"
                          className="h-48 w-full rounded-xl object-cover object-top"
                        />
                      </div>
                    )}
                    {topSite.screenshots?.mobileUrl && (
                      <div className="overflow-hidden rounded-2xl border border-black/[0.08] bg-white p-2.5 dark:border-white/[0.1] dark:bg-[#1d1d1f]">
                        <div className="mb-1.5 text-[11px] font-medium text-[#0000008f] dark:text-[#f5f5f7]/60">
                          390px Mobile Capture
                        </div>
                        <img
                          src={topSite.screenshots.mobileUrl}
                          alt="Best mobile"
                          className="mx-auto h-48 rounded-xl object-cover object-top"
                        />
                      </div>
                    )}
                  </div>
                )}

                <div className="rounded-2xl border border-black/[0.08] bg-white p-4 shadow-card dark:border-white/[0.1] dark:bg-[#1d1d1f]">
                  <div className="mb-3 text-xs font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    8-Parameter Score Breakdown
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {CATEGORY_WEIGHTS.map((cat) => (
                      <ProgressBar
                        key={cat.key}
                        label={cat.label}
                        score={topSite.scores?.[cat.key]}
                        weightPercent={cat.percent}
                      />
                    ))}
                  </div>
                </div>

                <div className="flex justify-end gap-2">
                  <Link
                    to={`/audits/${topSite.auditId}/report`}
                    onClick={onClose}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#1d1d1f] px-4 py-2 text-xs font-semibold text-white hover:bg-black dark:bg-[#0071e3]"
                  >
                    View Full Report <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            ) : (
              <p className="py-10 text-center text-xs text-[#0000008f] dark:text-[#f5f5f7]/60">
                Complete an audit to spotlight the top-performing website.
              </p>
            )
          )}

          {activeKey === 'average' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between rounded-2xl border border-black/[0.08] bg-white p-4 shadow-card dark:border-white/[0.1] dark:bg-[#1d1d1f]">
                <div>
                  <div className="text-xs font-medium text-[#0000008f] dark:text-[#f5f5f7]/60">
                    Global Mean Across All Completed Audits
                  </div>
                  <div className="mt-0.5 text-2xl font-bold font-mono text-[#1d1d1f] dark:text-[#f5f5f7]">
                    {stats.averageUiUxScore || '—'} <span className="text-xs font-normal opacity-60">/ 100</span>
                  </div>
                </div>
                <ScoreBadge score={stats.averageUiUxScore || null} size="lg" />
              </div>

              <div className="rounded-2xl border border-black/[0.08] bg-white p-5 shadow-card dark:border-white/[0.1] dark:bg-[#1d1d1f]">
                <div className="mb-4 text-xs font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  Average Score by Parameter
                </div>
                <div className="space-y-3.5">
                  {categoryAverages.map((cat) => (
                    <ProgressBar
                      key={cat.key}
                      label={cat.label}
                      score={cat.avg}
                      weightPercent={cat.percent}
                    />
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

