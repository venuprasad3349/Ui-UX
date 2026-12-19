import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Trophy, RefreshCw, ArrowUpRight } from 'lucide-react';
import { auditsApi } from '../api/auditsApi';
import { PageHeader } from '../components/layout/PageHeader';
import { LoadingView } from '../components/common/LoadingView';
import { ScoreBadge } from '../components/common/ScoreBadge';

function CellVal({ value }) {
  return (
    <span className="font-mono text-xs font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
      {typeof value === 'number' ? value : <span className="text-[11px] text-[#0000008f] dark:text-[#f5f5f7]/50">Not Tested</span>}
    </span>
  );
}

export function LeaderboardPage() {
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchLeaderboard = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await auditsApi.getLeaderboard();
      setEntries(res.leaderboard || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLeaderboard();
  }, []);

  return (
    <div>
      <PageHeader
        title="Developer Leaderboard"
        subtitle="Transparent global ranking across completed audits: Overall, Desktop, Mobile, Tablet, Visual, UX, Accessibility, Performance, Functionality, and Stability."
        actions={
          <button
            type="button"
            onClick={fetchLeaderboard}
            className="inline-flex items-center gap-2 rounded-full border border-black/[0.1] bg-white px-4 py-2 text-xs font-medium text-[#1d1d1f] shadow-sm hover:bg-black/[0.04] dark:border-white/[0.14] dark:bg-[#1d1d1f] dark:text-[#f5f5f7]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        }
      />

      {error && (
        <div className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
          {error}
        </div>
      )}

      {loading ? (
        <LoadingView variant="report" title="Loading Developer Leaderboard..." />
      ) : entries.length === 0 ? (
        <div className="rounded-2xl border border-black/[0.08] bg-white p-10 text-center text-xs text-[#0000008f] shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f] dark:text-[#f5f5f7]/60">
          No completed website audits yet. Run an audit to populate the leaderboard.
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-black/[0.08] bg-white shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f]">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-black/[0.08] bg-[rgb(245,245,247)] text-[#0000008f] dark:border-white/[0.1] dark:bg-black/40 dark:text-[#f5f5f7]/65">
                <tr>
                  <th className="px-4 py-3">Rank</th>
                  <th className="px-4 py-3">Developer / URL</th>
                  <th className="px-3 py-3 text-center">Overall</th>
                  <th className="px-3 py-3 text-center">Desktop</th>
                  <th className="px-3 py-3 text-center">Mobile</th>
                  <th className="px-3 py-3 text-center">Tablet</th>
                  <th className="px-2.5 py-3 text-center">Visual</th>
                  <th className="px-2.5 py-3 text-center">UX</th>
                  <th className="px-2.5 py-3 text-center">A11y</th>
                  <th className="px-2.5 py-3 text-center">Perf</th>
                  <th className="px-2.5 py-3 text-center">Func</th>
                  <th className="px-2.5 py-3 text-center">Stability</th>
                  <th className="px-4 py-3 text-right">Audit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.06] dark:divide-white/[0.08]">
                {entries.map((row) => (
                  <tr key={`${row.auditId}-${row.slot}`} className="hover:bg-[rgb(245,245,247)]/70 dark:hover:bg-white/[0.04]">
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex h-6 w-6 items-center justify-center rounded-full font-mono text-xs font-bold ${
                          row.rank === 1
                            ? 'bg-emerald-600 text-white'
                            : 'bg-[rgb(245,245,247)] text-[#1d1d1f] dark:bg-white/[0.1] dark:text-[#f5f5f7]'
                        }`}
                      >
                        {row.rank === 1 ? <Trophy className="h-3.5 w-3.5" /> : row.rank}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">{row.developerLabel}</div>
                      <div className="max-w-[210px] truncate font-mono text-[11px] text-[#0000008f] dark:text-[#f5f5f7]/55">
                        {row.url}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-center">
                      <ScoreBadge score={row.overall} size="sm" />
                    </td>
                    <td className="px-3 py-3 text-center"><CellVal value={row.desktopScore} /></td>
                    <td className="px-3 py-3 text-center"><CellVal value={row.mobileScore} /></td>
                    <td className="px-3 py-3 text-center"><CellVal value={row.tabletScore} /></td>
                    <td className="px-2.5 py-3 text-center"><CellVal value={row.visualDesign} /></td>
                    <td className="px-2.5 py-3 text-center"><CellVal value={row.userExperience} /></td>
                    <td className="px-2.5 py-3 text-center"><CellVal value={row.accessibility} /></td>
                    <td className="px-2.5 py-3 text-center"><CellVal value={row.performance} /></td>
                    <td className="px-2.5 py-3 text-center"><CellVal value={row.navigationFunctionality} /></td>
                    <td className="px-2.5 py-3 text-center"><CellVal value={row.stability} /></td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        to={`/audits/${row.auditId}/compare`}
                        className="inline-flex items-center gap-1 rounded-full border border-black/[0.1] px-2.5 py-1 text-[11px] font-medium text-[#0071e3] hover:bg-[#0071e3]/10 dark:border-white/[0.14] dark:text-[#2997ff]"
                      >
                        Inspect <ArrowUpRight className="h-3 w-3" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

