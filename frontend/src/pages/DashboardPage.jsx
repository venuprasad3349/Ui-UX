import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  PlusCircle,
  Globe,
  FileCheck2,
  Trophy,
  Gauge,
  ArrowRight,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Trash2,
  Columns3,
  Loader2,
  X,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { useAudits } from '../hooks/useAudits';
import { auditsApi } from '../api/auditsApi';
import { PageHeader } from '../components/layout/PageHeader';
import { LoadingBanner, LoadingView } from '../components/common/LoadingView';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { StatusBadge } from '../components/common/StatusBadge';
import { ScoreBadge } from '../components/common/ScoreBadge';
import { KpiDetailModal } from '../components/dashboard/KpiDetailModal';

function AnimatedKpiValue({ value, decimals = 0 }) {
  const target = Number(value);
  const isValid = value !== null && value !== undefined && value !== '' && !Number.isNaN(target);
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    if (!isValid) return;
    let rafId;
    const duration = 600;
    const start = performance.now();
    const step = (now) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(target * eased);
      if (progress < 1) rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [target, isValid]);

  if (!isValid) return '—';
  return decimals === 0 ? Math.round(display) : display.toFixed(decimals);
}

export function DashboardPage() {
  const navigate = useNavigate();
  const { audits, stats, loading, backendConnected, refresh } = useAudits();
  const [selectedIds, setSelectedIds] = useState([]);
  const [deleteTarget, setDeleteTarget] = useState(null); // { mode: 'single', audit } | { mode: 'bulk', count }
  const [deleting, setDeleting] = useState(false);
  const [comparing, setComparing] = useState(false);
  const [actionError, setActionError] = useState(null);
  const [activeKpiKey, setActiveKpiKey] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(6);

  const totalPages = Math.max(1, Math.ceil(audits.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const pageStartIdx = (safePage - 1) * pageSize;
  const paginatedAudits = useMemo(
    () => audits.slice(pageStartIdx, pageStartIdx + pageSize),
    [audits, pageStartIdx, pageSize]
  );

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  useEffect(() => {
    const validSet = new Set(audits.map((a) => a.id));
    setSelectedIds((prev) => prev.filter((id) => validSet.has(id)));
  }, [audits]);

  const toggleSelect = (id) => {
    setActionError(null);
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const pageIds = paginatedAudits.map((a) => a.id);
  const allPageSelected = pageIds.length > 0 && pageIds.every((id) => selectedIds.includes(id));

  const toggleSelectAll = () => {
    setActionError(null);
    if (allPageSelected) {
      setSelectedIds((prev) => prev.filter((id) => !pageIds.includes(id)));
    } else {
      setSelectedIds((prev) => [...new Set([...prev, ...pageIds])]);
    }
  };

  const selectedCompletedSitesCount = useMemo(() => {
    return audits
      .filter((a) => selectedIds.includes(a.id))
      .reduce(
        (sum, a) => sum + (a.sites || []).filter((s) => s.status === 'completed').length,
        0
      );
  }, [audits, selectedIds]);

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setActionError(null);
    setDeleting(true);
    try {
      if (deleteTarget.mode === 'single' && deleteTarget.audit) {
        await auditsApi.deleteAudit(deleteTarget.audit.id);
        setSelectedIds((prev) => prev.filter((x) => x !== deleteTarget.audit.id));
      } else if (deleteTarget.mode === 'bulk') {
        for (const id of selectedIds) {
          await auditsApi.deleteAudit(id);
        }
        setSelectedIds([]);
      }
      setDeleteTarget(null);
      await refresh();
    } catch (err) {
      setActionError(err.message);
    } finally {
      setDeleting(false);
    }
  };

  const handleCompareSelected = async () => {
    setActionError(null);
    setComparing(true);
    try {
      const res = await auditsApi.compareSelected(selectedIds);
      const newAuditId = res?.audit?.id;
      if (newAuditId) {
        navigate(`/audits/${newAuditId}/compare`);
      }
    } catch (err) {
      setActionError(err.message);
    } finally {
      setComparing(false);
    }
  };

  const kpis = [
    {
      key: 'websites',
      label: 'Total Websites Analyzed',
      value: stats.totalWebsitesAnalyzed,
      icon: Globe,
      hint: 'Across Supabase audits',
      decimals: 0,
    },
    {
      key: 'reports',
      label: 'Total Comparison Reports',
      value: stats.totalComparisonReports,
      icon: FileCheck2,
      hint: 'Completed evaluations',
      decimals: 0,
    },
    {
      key: 'best',
      label: 'Best-Performing Website',
      value: stats.bestPerformingWebsite ? stats.bestPerformingWebsite.developerLabel : '—',
      icon: Trophy,
      hint: stats.bestPerformingWebsite
        ? `${stats.bestPerformingWebsite.overall} / 100 • ${stats.bestPerformingWebsite.url}`
        : 'No completed audits yet',
      isText: true,
    },
    {
      key: 'average',
      label: 'Average UI/UX Score',
      value: stats.averageUiUxScore || null,
      icon: Gauge,
      hint: 'Weighted 8-parameter mean',
      decimals: 1,
    },
  ];

  const canCompare =
    selectedIds.length >= 2 &&
    selectedCompletedSitesCount >= 2 &&
    selectedCompletedSitesCount <= 5;

  return (
    <div>
      <PageHeader
        title="Dashboard"
        subtitle="Benchmark developer UI/UX quality, select single audits to compare side-by-side, or manage saved reports."
        actions={
          <>
            <button
              type="button"
              onClick={refresh}
              className="inline-flex items-center gap-2 rounded-full border border-black/[0.1] bg-white px-4 py-2 text-xs font-medium text-[#1d1d1f] shadow-sm transition hover:bg-black/[0.04] dark:border-white/[0.14] dark:bg-[#1d1d1f] dark:text-[#f5f5f7] dark:hover:bg-white/[0.08]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <Link
              to="/new"
              className="inline-flex items-center gap-2 rounded-full bg-[#1d1d1f] px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-black dark:bg-[#0071e3] dark:hover:bg-[#0077ed]"
            >
              <PlusCircle className="h-4 w-4" />
              Start New Comparison
            </Link>
          </>
        }
      />

      {/* Backend connection status pill */}
      <div
        style={{ animationDelay: '0ms' }}
        className="animate-apple-enter mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-black/[0.08] bg-white px-4 py-3 text-xs shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f]"
      >
        <div className="flex items-center gap-2">
          {backendConnected ? (
            <>
              <span className="relative flex h-2.5 w-2.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
              </span>
              <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              <span className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                API Server Connected
              </span>
              <span className="text-[#0000008f] dark:text-[#f5f5f7]/60">
                • Ready for live Playwright, Lighthouse, axe-core &amp; Vision AI runs
              </span>
            </>
          ) : (
            <>
              <AlertCircle className="h-4 w-4 text-amber-500" />
              <span className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                Backend Server Offline
              </span>
              <span className="text-[#0000008f] dark:text-[#f5f5f7]/60">
                • Start the backend server (`npm run dev` in `backend/`) to load and run live Supabase audits.
              </span>
            </>
          )}
        </div>
      </div>

      {/* Animated Clickable KPI Cards */}
      <div className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((kpi, idx) => {
          const Icon = kpi.icon;
          return (
            <button
              key={kpi.key}
              type="button"
              onClick={() => setActiveKpiKey(kpi.key)}
              style={{ animationDelay: `${60 + idx * 70}ms` }}
              className="animate-apple-enter apple-card-hover group cursor-pointer rounded-2xl border border-black/[0.08] bg-white p-5 text-left shadow-card hover:border-[#0071e3]/40 focus:outline-none focus:ring-2 focus:ring-[#0071e3]/30 dark:border-white/[0.12] dark:bg-[#1d1d1f] dark:hover:border-[#2997ff]/45"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#0000008f] dark:text-[#f5f5f7]/65">{kpi.label}</span>
                <div className="rounded-xl bg-[rgb(245,245,247)] p-2 text-[#1d1d1f] transition-transform duration-200 group-hover:scale-110 group-hover:bg-[#0071e3]/10 group-hover:text-[#0071e3] dark:bg-white/[0.08] dark:text-[#f5f5f7] dark:group-hover:text-[#2997ff]">
                  <Icon className="h-4 w-4" />
                </div>
              </div>
              <div
                className={`mt-3 font-semibold tracking-tight text-[#1d1d1f] dark:text-[#f5f5f7] ${
                  kpi.isText ? 'truncate text-base' : 'text-2xl font-mono'
                }`}
                title={String(kpi.value ?? '')}
              >
                {kpi.isText ? kpi.value : <AnimatedKpiValue value={kpi.value} decimals={kpi.decimals} />}
              </div>
              <div className="mt-1.5 flex items-center justify-between gap-2">
                <p className="truncate text-xs text-[#0000008f] dark:text-[#f5f5f7]/55" title={kpi.hint}>
                  {kpi.hint}
                </p>
                <span className="shrink-0 text-[11px] font-medium text-[#0071e3] opacity-0 transition-opacity duration-200 group-hover:opacity-100 dark:text-[#2997ff]">
                  Details →
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {actionError && (
        <div className="animate-apple-enter mb-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
          <strong>Action Error:</strong> {actionError}
        </div>
      )}

      {/* Selection Action Bar (appears smoothly when 1+ rows selected) */}
      {selectedIds.length > 0 && (
        <div className="animate-apple-enter mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#0071e3]/30 bg-white px-4 py-3 shadow-apple dark:border-[#2997ff]/35 dark:bg-[#1d1d1f]">
          <div className="flex items-center gap-2.5 text-xs">
            <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-[#0071e3] px-2 font-mono font-semibold text-white">
              {selectedIds.length}
            </span>
            <span className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
              Selected ({selectedCompletedSitesCount} completed site{selectedCompletedSitesCount === 1 ? '' : 's'})
            </span>
            {selectedIds.length >= 2 && selectedCompletedSitesCount > 5 && (
              <span className="text-rose-600 dark:text-rose-400">
                • Max 5 sites per comparison
              </span>
            )}
            {selectedIds.length === 1 && (
              <span className="text-[#0000008f] dark:text-[#f5f5f7]/60">
                • Select 1+ more completed audit to compare side-by-side
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCompareSelected}
              disabled={!canCompare || comparing || deleting}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#0071e3] px-4 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#0077ed] disabled:opacity-45"
            >
              {comparing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Columns3 className="h-3.5 w-3.5" />
              )}
              {comparing ? 'Building Comparison...' : `Compare Selected (${selectedCompletedSitesCount})`}
            </button>

            <button
              type="button"
              onClick={() => setDeleteTarget({ mode: 'bulk', count: selectedIds.length })}
              disabled={deleting || comparing}
              className="inline-flex items-center gap-1.5 rounded-full border border-rose-300 bg-rose-50 px-3.5 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:opacity-50 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete Selected
            </button>

            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="rounded-full p-1.5 text-[#0000008f] hover:bg-black/[0.06] dark:text-[#f5f5f7]/60 dark:hover:bg-white/[0.1]"
              title="Clear selection"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {loading && audits.length === 0 ? (
        <div className="mb-6">
          <LoadingView
            variant="table"
            title="Syncing Audits from Database..."
            subtitle="Fetching comparison history, scores, and reports."
          />
        </div>
      ) : loading ? (
        <LoadingBanner
          title="Refreshing Audit History..."
          subtitle="Syncing latest scores and active audit statuses."
        />
      ) : null}

      {audits.filter((a) => a.status === 'capturing' || a.status === 'analyzing').length > 0 && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#0071e3]/30 bg-[#0071e3]/5 px-5 py-3.5 text-xs dark:border-[#2997ff]/30 dark:bg-[#2997ff]/10">
          <div className="flex items-center gap-2.5">
            <Loader2 className="h-4 w-4 animate-spin text-[#0071e3] dark:text-[#2997ff]" />
            <span>
              <strong>Active Background Audit Running:</strong>{' '}
              {audits
                .filter((a) => a.status === 'capturing' || a.status === 'analyzing')
                .map((a) => `${a.title} (${a.progress?.progressPercent ?? 10}%)`)
                .join(' • ')}
            </span>
          </div>
          <Link
            to={`/audits/${audits.find((a) => a.status === 'capturing' || a.status === 'analyzing').id}/compare`}
            className="rounded-full bg-[#0071e3] px-3.5 py-1.5 font-semibold text-white hover:bg-[#0077ed]"
          >
            View Live Progress →
          </Link>
        </div>
      )}

      {/* Recent Comparison History */}
      <div
        style={{ animationDelay: '240ms' }}
        className="animate-apple-enter overflow-hidden rounded-2xl border border-black/[0.08] bg-white shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f]"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.08] px-5 py-4 dark:border-white/[0.1]">
          <div>
            <h2 className="text-sm font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">Recent Evaluation History</h2>
            <p className="text-xs text-[#0000008f] dark:text-[#f5f5f7]/60">
              Check 2–5 single or multi-site audits to compare them together, or delete old entries
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-black/[0.08] bg-[rgb(245,245,247)] text-xs font-medium text-[#0000008f] dark:border-white/[0.1] dark:bg-black/40 dark:text-[#f5f5f7]/60">
              <tr>
                <th className="w-10 px-4 py-3">
                  <input
                    type="checkbox"
                    aria-label="Select all audits on page"
                    checked={allPageSelected}
                    onChange={toggleSelectAll}
                    className="h-4 w-4 rounded border-black/20 accent-[#0071e3]"
                  />
                </th>
                <th className="px-4 py-3">Audit Title</th>
                <th className="px-4 py-3">Websites</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Winner / Developer</th>
                <th className="px-4 py-3">Top Score</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.06] dark:divide-white/[0.08]">
              {!loading && audits.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-12 text-center text-xs text-[#0000008f] dark:text-[#f5f5f7]/60">
                    No audits recorded yet. Click <strong className="text-[#1d1d1f] dark:text-[#f5f5f7]">Start New Comparison</strong> to evaluate your first website(s).
                  </td>
                </tr>
              ) : (
                paginatedAudits.map((audit, idx) => {
                  const sorted = [...(audit.sites || [])].sort(
                    (a, b) => (b?.scores?.overall ?? -1) - (a?.scores?.overall ?? -1)
                  );
                  const winner = sorted[0];
                  const isSelected = selectedIds.includes(audit.id);

                  return (
                    <tr
                      key={audit.id}
                      style={{ animationDelay: `${260 + Math.min(idx, 8) * 40}ms` }}
                      className={`animate-apple-enter transition-colors duration-200 ${
                        isSelected
                          ? 'bg-[#0071e3]/[0.06] dark:bg-[#2997ff]/[0.1]'
                          : 'hover:bg-[rgb(245,245,247)]/80 dark:hover:bg-white/[0.04]'
                      }`}
                    >
                      <td className="px-4 py-3.5">
                        <input
                          type="checkbox"
                          aria-label={`Select ${audit.title}`}
                          checked={isSelected}
                          onChange={() => toggleSelect(audit.id)}
                          className="h-4 w-4 rounded border-black/20 accent-[#0071e3]"
                        />
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">{audit.title}</div>
                        <div className="text-xs text-[#0000008f] dark:text-[#f5f5f7]/50">
                          {new Date(audit.createdAt).toLocaleString()}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[#0000008f] dark:text-[#f5f5f7]/75">
                        {(audit.sites || []).map((s) => s.slot).join(', ')} ({(audit.sites || []).length} site{(audit.sites || []).length === 1 ? '' : 's'})
                      </td>
                      <td className="px-4 py-3.5">
                        <StatusBadge
                          status={audit.status}
                          outcome={audit.progress?.outcome || audit.report?.outcome}
                        />
                      </td>
                      <td className="px-4 py-3.5 text-xs font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                        {audit.status === 'completed' && winner ? winner.developerLabel : '—'}
                      </td>
                      <td className="px-4 py-3.5">
                        {audit.status === 'completed' && winner?.scores?.overall !== undefined ? (
                          <ScoreBadge score={winner.scores.overall} size="sm" />
                        ) : (
                          <span className="text-xs text-[#0000008f] dark:text-[#f5f5f7]/50">Pending</span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex items-center gap-2">
                          <Link
                            to={`/audits/${audit.id}/compare`}
                            className="inline-flex items-center gap-1 rounded-full border border-black/[0.1] px-3 py-1.5 text-xs font-medium text-[#1d1d1f] transition hover:bg-black/[0.04] dark:border-white/[0.15] dark:text-[#f5f5f7] dark:hover:bg-white/[0.08]"
                          >
                            Compare
                            <ArrowRight className="h-3 w-3" />
                          </Link>
                          <Link
                            to={`/audits/${audit.id}/report`}
                            className="inline-flex items-center gap-1 rounded-full bg-[#1d1d1f] px-3 py-1.5 text-xs font-medium text-white transition hover:bg-black dark:bg-[#0071e3] dark:hover:bg-[#0077ed]"
                          >
                            Report
                          </Link>

                          <button
                            type="button"
                            onClick={() => setDeleteTarget({ mode: 'single', audit })}
                            title="Delete audit"
                            className="rounded-full p-1.5 text-[#0000008f] transition hover:bg-rose-50 hover:text-rose-600 dark:text-[#f5f5f7]/60 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {!loading && audits.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-black/[0.08] px-5 py-3.5 text-xs dark:border-white/[0.1]">
            <div className="flex items-center gap-3 text-[#0000008f] dark:text-[#f5f5f7]/60">
              <span>
                Showing{' '}
                <strong className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {pageStartIdx + 1}–{Math.min(pageStartIdx + pageSize, audits.length)}
                </strong>{' '}
                of{' '}
                <strong className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {audits.length}
                </strong>
              </span>

              <label className="inline-flex items-center gap-1.5">
                <span>Rows:</span>
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setCurrentPage(1);
                  }}
                  aria-label="Rows per page"
                  className="rounded-lg border border-black/[0.1] bg-white px-2 py-1 text-xs text-[#1d1d1f] focus:border-[#0071e3] focus:outline-none dark:border-white/[0.15] dark:bg-black/50 dark:text-[#f5f5f7]"
                >
                  <option value={6}>6</option>
                  <option value={10}>10</option>
                  <option value={20}>20</option>
                </select>
              </label>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 rounded-full border border-black/[0.1] px-3 py-1.5 font-medium text-[#1d1d1f] transition hover:bg-black/[0.04] disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/[0.15] dark:text-[#f5f5f7] dark:hover:bg-white/[0.08]"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Prev
              </button>

              {Array.from({ length: totalPages }, (_, idx) => idx + 1)
                .filter(
                  (p) => p === 1 || p === totalPages || Math.abs(p - safePage) <= 1
                )
                .reduce((acc, p, idx, arr) => {
                  if (idx > 0 && p - arr[idx - 1] > 1) {
                    acc.push(`ellipsis-${p}`);
                  }
                  acc.push(p);
                  return acc;
                }, [])
                .map((item) =>
                  typeof item === 'string' ? (
                    <span
                      key={item}
                      className="px-1.5 text-[#0000008f] dark:text-[#f5f5f7]/50"
                    >
                      …
                    </span>
                  ) : (
                    <button
                      key={item}
                      type="button"
                      onClick={() => setCurrentPage(item)}
                      className={`h-7 min-w-[28px] rounded-full px-2 font-mono text-xs font-medium transition ${
                        item === safePage
                          ? 'bg-[#1d1d1f] text-white dark:bg-[#0071e3]'
                          : 'border border-black/[0.1] text-[#1d1d1f] hover:bg-black/[0.04] dark:border-white/[0.15] dark:text-[#f5f5f7] dark:hover:bg-white/[0.08]'
                      }`}
                    >
                      {item}
                    </button>
                  )
                )}

              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex items-center gap-1 rounded-full border border-black/[0.1] px-3 py-1.5 font-medium text-[#1d1d1f] transition hover:bg-black/[0.04] disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/[0.15] dark:text-[#f5f5f7] dark:hover:bg-white/[0.08]"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      <KpiDetailModal
        activeKey={activeKpiKey}
        onClose={() => setActiveKpiKey(null)}
        audits={audits}
        stats={stats}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={
          deleteTarget?.mode === 'bulk'
            ? `Delete ${deleteTarget.count} Selected Audit(s)?`
            : `Delete "${deleteTarget?.audit?.title || 'Audit'}"?`
        }
        message={
          deleteTarget?.mode === 'bulk'
            ? `This will permanently remove ${deleteTarget.count} selected evaluation record(s), their scores, reports, and captured screenshots from Supabase.`
            : 'This will permanently remove this evaluation record, its scores, comparison report, and captured screenshots from Supabase.'
        }
        confirmLabel="Delete Permanently"
        tone="danger"
        loading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
