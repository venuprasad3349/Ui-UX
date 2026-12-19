import React, { useState } from 'react';
import { useParams } from 'react-router-dom';
import { Gauge, Monitor, Smartphone, AlertCircle } from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from 'recharts';
import { useAuditDetail } from '../hooks/useAuditDetail';
import { PageHeader } from '../components/layout/PageHeader';
import { SiteSelectorBar } from '../components/common/SiteSelectorBar';
import { EmptyAuditState } from '../components/common/EmptyAuditState';
import { LoadingView } from '../components/common/LoadingView';
import { ScoreBadge } from '../components/common/ScoreBadge';

function DevicePerfPanel({ title, icon: Icon, lh }) {
  const tested = lh?.tested === true;
  const res = lh?.resources || null;

  return (
    <div className="space-y-4 rounded-2xl border border-black/[0.08] bg-white p-5 shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f]">
      <div className="flex items-center justify-between border-b border-black/[0.06] pb-3 dark:border-white/[0.08]">
        <div className="flex items-center gap-2">
          <Icon className="h-4 w-4 text-[#0071e3]" />
          <div>
            <h2 className="text-sm font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">{title}</h2>
            <p className="text-[11px] text-[#0000008f] dark:text-[#f5f5f7]/60">
              Engine: {lh?.source || (tested ? 'lighthouse' : 'Not Tested')}
            </p>
          </div>
        </div>
        <ScoreBadge score={tested ? lh.performanceScore : null} size="md" />
      </div>

      {!tested ? (
        <div className="rounded-xl bg-[rgb(245,245,247)] p-5 text-xs text-[#0000008f] dark:bg-black/45 dark:text-[#f5f5f7]/60">
          Not Tested — {lh?.error || 'Performance audit did not run.'}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5 text-xs">
            <div className="rounded-xl bg-[rgb(245,245,247)] p-3 dark:bg-black/45">
              <div className="text-[10px] text-[#0000008f] dark:text-[#f5f5f7]/60">LCP</div>
              <div className="mt-1 font-mono font-semibold">{lh.lcpMs ?? 'Not Tested'} ms</div>
            </div>
            <div className="rounded-xl bg-[rgb(245,245,247)] p-3 dark:bg-black/45">
              <div className="text-[10px] text-[#0000008f] dark:text-[#f5f5f7]/60">CLS</div>
              <div className="mt-1 font-mono font-semibold">{lh.cls ?? 'Not Tested'}</div>
            </div>
            <div className="rounded-xl bg-[rgb(245,245,247)] p-3 dark:bg-black/45">
              <div className="text-[10px] text-[#0000008f] dark:text-[#f5f5f7]/60">INP</div>
              <div className="mt-1 font-mono font-semibold">{lh.inpMs !== null && lh.inpMs !== undefined ? `${lh.inpMs} ms` : 'Not Measurable'}</div>
            </div>
            <div className="rounded-xl bg-[rgb(245,245,247)] p-3 dark:bg-black/45">
              <div className="text-[10px] text-[#0000008f] dark:text-[#f5f5f7]/60">TBT</div>
              <div className="mt-1 font-mono font-semibold">{lh.tbtMs ?? 'Not Tested'} ms</div>
            </div>
            <div className="rounded-xl bg-[rgb(245,245,247)] p-3 dark:bg-black/45">
              <div className="text-[10px] text-[#0000008f] dark:text-[#f5f5f7]/60">Load Time</div>
              <div className="mt-1 font-mono font-semibold">{lh.loadingTimeMs ?? 'Not Tested'} ms</div>
            </div>
          </div>

          {res && (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2 text-[11px] font-mono">
                <span className="rounded-full bg-[rgb(245,245,247)] px-3 py-1 dark:bg-black/45">
                  Requests: {res.totalRequests}
                </span>
                <span className="rounded-full bg-[rgb(245,245,247)] px-3 py-1 dark:bg-black/45">
                  Transfer: {res.totalTransferKb} KB
                </span>
                <span className="rounded-full bg-amber-500/15 px-3 py-1 text-amber-700 dark:text-amber-300">
                  Slow (&gt;=500ms): {res.slowResourcesCount}
                </span>
                <span className="rounded-full bg-rose-500/15 px-3 py-1 text-rose-700 dark:text-rose-300">
                  Render-Blocking: {res.renderBlockingCount}
                </span>
              </div>

              {(res.slowestResources || []).length > 0 && (
                <div>
                  <h3 className="mb-1.5 flex items-center gap-1 text-xs font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    <AlertCircle className="h-3.5 w-3.5 text-amber-500" /> Slowest / Heavy Resources
                  </h3>
                  <div className="max-h-44 space-y-1 overflow-y-auto text-[11px]">
                    {res.slowestResources.map((r, i) => (
                      <div key={i} className="flex items-center justify-between gap-2 rounded-lg bg-[rgb(245,245,247)] px-3 py-1.5 font-mono dark:bg-black/45">
                        <span className="truncate">{r.name}</span>
                        <span className="shrink-0 text-[#0000008f] dark:text-[#f5f5f7]/70">
                          {r.durationMs}ms • {r.transferKb}KB
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function PerformanceReportPage() {
  const { id } = useParams();
  const { audit, loading, error } = useAuditDetail(id);
  const [selectedSlot, setSelectedSlot] = useState('A');

  const sites = audit?.sites || [];
  const activeSite = sites.find((s) => s.slot === selectedSlot) || sites[0];

  const chartData = sites.map((s) => ({
    name: `Site ${s.slot}`,
    Desktop: s.objectiveMetrics?.desktop?.lighthouse?.performanceScore ?? 0,
    Mobile: s.objectiveMetrics?.mobile?.lighthouse?.performanceScore ?? 0,
  }));

  return (
    <div>
      <PageHeader
        title="AI Performance Intelligence"
        subtitle="Independent Desktop and Mobile Core Web Vitals (LCP, CLS, INP, TBT), load speed, and resource loading bottlenecks."
      />

      {error && (
        <div className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
          {error}
        </div>
      )}

      {loading ? (
        <LoadingView variant="analysis" title="Loading Lighthouse & Resource Telemetry..." />
      ) : !activeSite ? (
        <EmptyAuditState title="No Performance Data Yet" />
      ) : (
        <>
          <SiteSelectorBar
            auditId={audit?.id}
            sites={sites}
            selectedSlot={activeSite.slot}
            onSelectSlot={setSelectedSlot}
          />

          <div className="mb-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
            <DevicePerfPanel
              title="Desktop Performance (1440×900)"
              icon={Monitor}
              lh={activeSite.objectiveMetrics?.desktop?.lighthouse}
            />
            <DevicePerfPanel
              title="Mobile Performance (390×844)"
              icon={Smartphone}
              lh={activeSite.objectiveMetrics?.mobile?.lighthouse}
            />
          </div>

          {sites.length > 0 && (
            <div className="rounded-2xl border border-black/[0.08] bg-white p-5 shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f]">
              <div className="mb-4 flex items-center gap-2">
                <Gauge className="h-4 w-4 text-[#0071e3]" />
                <h2 className="text-sm font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  Desktop vs Mobile Performance Score Comparison
                </h2>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.35} />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar dataKey="Desktop" fill="#0071e3" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="Mobile" fill="#10b981" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

