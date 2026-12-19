import React, { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Sparkles, Wand2, ArrowUpRight } from 'lucide-react';
import { useAuditDetail } from '../hooks/useAuditDetail';
import { PageHeader } from '../components/layout/PageHeader';
import { SiteSelectorBar } from '../components/common/SiteSelectorBar';
import { EmptyAuditState } from '../components/common/EmptyAuditState';
import { LoadingView } from '../components/common/LoadingView';

const CATEGORIES = ['All', 'Design', 'UX', 'Mobile', 'Accessibility', 'Performance', 'Stability'];
const PRIORITY_BADGE = {
  Critical: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
  High: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  Medium: 'bg-[#0071e3]/15 text-[#0071e3] dark:text-[#2997ff]',
  Low: 'bg-slate-500/15 text-slate-600 dark:text-slate-300',
};

export function RecommendationsPage() {
  const { id } = useParams();
  const { audit, loading, error } = useAuditDetail(id);
  const [selectedSlot, setSelectedSlot] = useState('A');
  const [category, setCategory] = useState('All');

  const sites = audit?.sites || [];
  const activeSite = sites.find((s) => s.slot === selectedSlot) || sites[0];

  const items = useMemo(() => {
    const structured = activeSite?.aiEvaluation?.structuredRecommendations;
    if (Array.isArray(structured) && structured.length > 0) return structured;
    const legacy = [
      ...(activeSite?.aiEvaluation?.desktop?.improvements || []).map((txt, idx) => ({
        id: `d-${idx}`,
        title: txt,
        category: 'Design',
        priority: 'Medium',
        viewport: 'desktop',
        expectedImpact: '+4–8 Desktop points',
        recommendation: txt,
        evidence: 'Desktop AI critique',
      })),
      ...(activeSite?.aiEvaluation?.mobile?.improvements || []).map((txt, idx) => ({
        id: `m-${idx}`,
        title: txt,
        category: 'Mobile',
        priority: 'High',
        viewport: 'mobile',
        expectedImpact: '+5–10 Mobile points',
        recommendation: txt,
        evidence: 'Mobile AI critique',
      })),
    ];
    return legacy;
  }, [activeSite]);

  const filtered = useMemo(
    () => (category === 'All' ? items : items.filter((r) => r.category === category)),
    [items, category]
  );

  return (
    <div>
      <PageHeader
        title="AI Recommendation Engine"
        subtitle="Prioritized design, UX, mobile, accessibility, performance, and stability upgrades backed by test evidence."
        actions={
          audit && (
            <Link
              to={`/audits/${audit.id}/visual`}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#0071e3] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0077ed]"
            >
              <Wand2 className="h-3.5 w-3.5" />
              Open AI Redesign Preview
            </Link>
          )
        }
      />

      {error && (
        <div className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
          {error}
        </div>
      )}

      {loading ? (
        <LoadingView variant="analysis" title="Generating Prioritized Recommendations..." />
      ) : !activeSite ? (
        <EmptyAuditState title="No Recommendations Yet" />
      ) : (
        <>
          <SiteSelectorBar
            auditId={audit?.id}
            sites={sites}
            selectedSlot={activeSite.slot}
            onSelectSlot={setSelectedSlot}
          />

          <div className="mb-5 flex flex-wrap gap-2">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                  category === cat
                    ? 'border-[#1d1d1f] bg-[#1d1d1f] text-white dark:border-[#0071e3] dark:bg-[#0071e3]'
                    : 'border-black/[0.1] bg-white text-[#1d1d1f] dark:border-white/[0.12] dark:bg-[#1d1d1f] dark:text-[#f5f5f7]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {filtered.length === 0 ? (
            <div className="rounded-2xl border border-black/[0.08] bg-white p-8 text-center text-xs text-[#0000008f] shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f] dark:text-[#f5f5f7]/60">
              No recommendations match this filter for {activeSite.developerLabel}.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {filtered.map((rec) => (
                <div
                  key={rec.id}
                  className="flex flex-col justify-between rounded-2xl border border-black/[0.08] bg-white p-5 shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f]"
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0071e3] dark:text-[#2997ff]">
                        <Sparkles className="h-3.5 w-3.5" />
                        {rec.category} • {rec.viewport || 'desktop'}
                      </span>
                      <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${PRIORITY_BADGE[rec.priority] || PRIORITY_BADGE.Medium}`}>
                        {rec.priority} Priority
                      </span>
                    </div>
                    <h3 className="mt-2 text-sm font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">{rec.title}</h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#0000008f] dark:text-[#f5f5f7]/75">
                      {rec.recommendation}
                    </p>
                  </div>

                  <div className="mt-4 space-y-2 border-t border-black/[0.06] pt-3 text-[11px] dark:border-white/[0.08]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#0000008f] dark:text-[#f5f5f7]/60">Expected Impact</span>
                      <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                        {rec.expectedImpact}
                      </span>
                    </div>
                    <div className="rounded-xl bg-[rgb(245,245,247)] px-3 py-2 font-mono text-[#1d1d1f]/80 dark:bg-black/45 dark:text-[#f5f5f7]/75">
                      Evidence: {rec.evidence}
                    </div>
                    {audit && (
                      <Link
                        to={`/audits/${audit.id}/visual`}
                        className="inline-flex items-center gap-1 font-semibold text-[#0071e3] hover:underline dark:text-[#2997ff]"
                      >
                        Preview AI Redesign <ArrowUpRight className="h-3.5 w-3.5" />
                      </Link>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

