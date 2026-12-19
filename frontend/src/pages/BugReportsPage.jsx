import React, { useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Bug, AlertOctagon, AlertTriangle, Info } from 'lucide-react';
import { useAuditDetail } from '../hooks/useAuditDetail';
import { PageHeader } from '../components/layout/PageHeader';
import { SiteSelectorBar } from '../components/common/SiteSelectorBar';
import { EmptyAuditState } from '../components/common/EmptyAuditState';
import { LoadingView } from '../components/common/LoadingView';

const SEVERITIES = ['All', 'Critical', 'High', 'Medium', 'Low'];

const SEV_STYLE = {
  Critical: 'bg-rose-500/15 text-rose-700 border-rose-400/40 dark:text-rose-300',
  High: 'bg-amber-500/15 text-amber-800 border-amber-400/40 dark:text-amber-300',
  Medium: 'bg-[#0071e3]/15 text-[#0071e3] border-[#0071e3]/35 dark:text-[#2997ff]',
  Low: 'bg-slate-500/15 text-slate-700 border-slate-400/35 dark:text-slate-300',
};

export function BugReportsPage() {
  const { id } = useParams();
  const { audit, loading, error } = useAuditDetail(id);
  const [selectedSlot, setSelectedSlot] = useState('A');
  const [severityFilter, setSeverityFilter] = useState('All');

  const sites = audit?.sites || [];
  const activeSite = sites.find((s) => s.slot === selectedSlot) || sites[0];
  const bugReport = activeSite?.objectiveMetrics?.bugReport || null;
  const bugs = bugReport?.bugs || [];
  const counts = bugReport?.bySeverity || { Critical: 0, High: 0, Medium: 0, Low: 0 };

  const filteredBugs = useMemo(
    () => (severityFilter === 'All' ? bugs : bugs.filter((b) => b.severity === severityFilter)),
    [bugs, severityFilter]
  );

  return (
    <div>
      <PageHeader
        title="AI Bug Reports"
        subtitle="Classified functional, network, image, console, layout-shift, overflow, and form defects with captured evidence."
      />

      {error && (
        <div className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
          {error}
        </div>
      )}

      {loading ? (
        <LoadingView variant="analysis" title="Compiling Bug Hunter Report..." />
      ) : !activeSite ? (
        <EmptyAuditState title="No Bug Reports Yet" />
      ) : (
        <>
          <SiteSelectorBar
            auditId={audit?.id}
            sites={sites}
            selectedSlot={activeSite.slot}
            onSelectSlot={setSelectedSlot}
          />

          {!bugReport ? (
            <div className="rounded-2xl border border-black/[0.08] bg-white p-8 text-center text-xs text-[#0000008f] shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f] dark:text-[#f5f5f7]/65">
              AI Bug Hunter: <strong>Not Tested</strong> for this legacy audit. Re-run analysis to generate structured bug severity reports.
            </div>
          ) : (
            <div className="space-y-6">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                {SEVERITIES.map((sev) => {
                  const val = sev === 'All' ? bugReport.total : counts[sev] ?? 0;
                  const active = severityFilter === sev;
                  return (
                    <button
                      key={sev}
                      type="button"
                      onClick={() => setSeverityFilter(sev)}
                      className={`rounded-2xl border p-4 text-left transition ${
                        active
                          ? 'border-[#0071e3] bg-[#0071e3]/10 dark:border-[#2997ff]'
                          : 'border-black/[0.08] bg-white dark:border-white/[0.12] dark:bg-[#1d1d1f]'
                      }`}
                    >
                      <div className="text-xs font-medium text-[#0000008f] dark:text-[#f5f5f7]/65">{sev}</div>
                      <div className="mt-1 font-mono text-2xl font-bold text-[#1d1d1f] dark:text-[#f5f5f7]">{val}</div>
                    </button>
                  );
                })}
              </div>

              {filteredBugs.length === 0 ? (
                <div className="rounded-2xl border border-black/[0.08] bg-white p-8 text-center text-xs text-emerald-700 shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f] dark:text-emerald-400">
                  Zero {severityFilter === 'All' ? '' : `${severityFilter} `}bugs detected for {activeSite.developerLabel}.
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredBugs.map((bug) => {
                    const Icon =
                      bug.severity === 'Critical' ? AlertOctagon : bug.severity === 'High' ? AlertTriangle : Info;
                    return (
                      <div
                        key={bug.id}
                        className="rounded-2xl border border-black/[0.08] bg-white p-5 shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f]"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <Bug className="h-4 w-4 text-[#0071e3]" />
                            <h3 className="text-sm font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">{bug.title}</h3>
                          </div>
                          <div className="flex items-center gap-2 text-[11px]">
                            <span className="rounded-full bg-[rgb(245,245,247)] px-2.5 py-0.5 font-mono dark:bg-white/[0.08]">
                              {bug.viewport}
                            </span>
                            <span className="rounded-full bg-[rgb(245,245,247)] px-2.5 py-0.5 dark:bg-white/[0.08]">
                              {bug.category}
                            </span>
                            <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-semibold ${SEV_STYLE[bug.severity] || SEV_STYLE.Medium}`}>
                              <Icon className="h-3 w-3" />
                              {bug.severity}
                            </span>
                          </div>
                        </div>
                        <p className="mt-2 text-xs text-[#0000008f] dark:text-[#f5f5f7]/75">{bug.description}</p>
                        <div className="mt-3 grid grid-cols-1 gap-2 text-xs md:grid-cols-2">
                          <div className="rounded-xl bg-[rgb(245,245,247)] px-3 py-2 font-mono text-[11px] dark:bg-black/45">
                            <strong>Evidence:</strong> {bug.evidence}
                          </div>
                          <div className="rounded-xl bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-800 dark:text-emerald-300">
                            <strong>Fix:</strong> {bug.recommendation}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

