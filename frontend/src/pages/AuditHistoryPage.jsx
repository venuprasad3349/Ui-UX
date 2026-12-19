import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, PlusCircle, RefreshCw, ArrowRight, Trash2 } from 'lucide-react';
import { useAudits } from '../hooks/useAudits';
import { auditsApi } from '../api/auditsApi';
import { PageHeader } from '../components/layout/PageHeader';
import { StatusBadge } from '../components/common/StatusBadge';
import { ScoreBadge } from '../components/common/ScoreBadge';
import { ConfirmDialog } from '../components/common/ConfirmDialog';

export function AuditHistoryPage() {
  const { audits, loading, refresh } = useAudits();
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return audits.filter((a) => {
      if (statusFilter !== 'all' && a.status !== statusFilter) return false;
      if (!q) return true;
      const siteText = (a.sites || []).map((s) => `${s.developerLabel} ${s.url}`).join(' ').toLowerCase();
      return (a.title || '').toLowerCase().includes(q) || siteText.includes(q);
    });
  }, [audits, query, statusFilter]);

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await auditsApi.deleteAudit(deleteTarget.id);
      setDeleteTarget(null);
      await refresh();
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Audit History"
        subtitle="Browse, search, inspect, and manage all saved UI/UX evaluations and comparisons."
        actions={
          <>
            <button
              type="button"
              onClick={refresh}
              className="inline-flex items-center gap-2 rounded-full border border-black/[0.1] bg-white px-4 py-2 text-xs font-medium text-[#1d1d1f] shadow-sm dark:border-white/[0.14] dark:bg-[#1d1d1f] dark:text-[#f5f5f7]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <Link
              to="/new"
              className="inline-flex items-center gap-2 rounded-full bg-[#1d1d1f] px-4 py-2 text-xs font-semibold text-white dark:bg-[#0071e3]"
            >
              <PlusCircle className="h-4 w-4" />
              New Audit
            </Link>
          </>
        }
      />

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-black/[0.08] bg-white p-4 shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f]">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#0000008f] dark:text-[#f5f5f7]/55" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by website URL, developer, or audit title..."
            className="w-full rounded-xl border border-black/[0.1] bg-[rgb(245,245,247)] py-2 pl-9 pr-3 text-xs text-[#1d1d1f] focus:border-[#0071e3] focus:outline-none dark:border-white/[0.14] dark:bg-black/50 dark:text-[#f5f5f7]"
          />
        </div>
        <div className="flex flex-wrap gap-1.5 text-xs">
          {['all', 'completed', 'analyzing', 'failed'].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded-full border px-3 py-1.5 font-medium capitalize ${
                statusFilter === st
                  ? 'border-[#1d1d1f] bg-[#1d1d1f] text-white dark:border-[#0071e3] dark:bg-[#0071e3]'
                  : 'border-black/[0.1] text-[#0000008f] dark:border-white/[0.12] dark:text-[#f5f5f7]/65'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-black/[0.08] bg-white shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f]">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-black/[0.08] bg-[rgb(245,245,247)] text-[#0000008f] dark:border-white/[0.1] dark:bg-black/40 dark:text-[#f5f5f7]/60">
              <tr>
                <th className="px-4 py-3">Audit</th>
                <th className="px-4 py-3">Sites</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Top Score</th>
                <th className="px-4 py-3 text-right">Modules</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.06] dark:divide-white/[0.08]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-[#0000008f] dark:text-[#f5f5f7]/60">
                    No matching audits found.
                  </td>
                </tr>
              ) : (
                filtered.map((a) => {
                  const topSite = [...(a.sites || [])].sort(
                    (x, y) => (y.scores?.overall ?? -1) - (x.scores?.overall ?? -1)
                  )[0];
                  return (
                    <tr key={a.id} className="hover:bg-[rgb(245,245,247)]/70 dark:hover:bg-white/[0.04]">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">{a.title}</div>
                        <div className="text-[11px] text-[#0000008f] dark:text-[#f5f5f7]/55">
                          {new Date(a.createdAt).toLocaleString()}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px]">
                        {(a.sites || []).map((s) => s.developerLabel).join(', ')}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={a.status} />
                      </td>
                      <td className="px-4 py-3">
                        <ScoreBadge score={topSite?.scores?.overall ?? null} size="sm" />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Link
                            to={`/audits/${a.id}/compare`}
                            className="inline-flex items-center gap-1 rounded-full bg-[#1d1d1f] px-3 py-1 text-[11px] font-semibold text-white dark:bg-[#0071e3]"
                          >
                            Workspace <ArrowRight className="h-3 w-3" />
                          </Link>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(a)}
                            className="rounded-full p-1.5 text-[#0000008f] hover:bg-rose-50 hover:text-rose-600 dark:text-[#f5f5f7]/60"
                            title="Delete audit"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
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
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Audit"
        message={`Delete "${deleteTarget?.title}"? This removes screenshots and reports permanently.`}
        confirmLabel="Delete"
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

