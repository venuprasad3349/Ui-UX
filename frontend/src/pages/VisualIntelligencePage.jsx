import React, { useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  Sparkles,
  ScanEye,
  Wand2,
  Monitor,
  Smartphone,
  Tablet,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Info,
} from 'lucide-react';
import { useAuditDetail } from '../hooks/useAuditDetail';
import { auditsApi } from '../api/auditsApi';
import { PageHeader } from '../components/layout/PageHeader';
import { SiteSelectorBar } from '../components/common/SiteSelectorBar';
import { EmptyAuditState } from '../components/common/EmptyAuditState';
import { LoadingView } from '../components/common/LoadingView';
import { ScoreBadge } from '../components/common/ScoreBadge';

const REDESIGN_SECTIONS = [
  'Hero & Above-the-Fold',
  'Navigation Header',
  'Card Grid & Spacing',
  'Mobile Layout & Touch Targets',
  'Accessibility & Contrast',
];

const SEVERITY_BOX = {
  Critical: 'border-rose-500 bg-rose-500/15 text-rose-700 dark:text-rose-300',
  High: 'border-amber-500 bg-amber-500/15 text-amber-700 dark:text-amber-300',
  Medium: 'border-[#0071e3] bg-[#0071e3]/15 text-[#0071e3] dark:text-[#2997ff]',
  Low: 'border-slate-400 bg-slate-400/15 text-slate-600 dark:text-slate-300',
};

export function VisualIntelligencePage() {
  const { id } = useParams();
  const { audit, loading, error, reload } = useAuditDetail(id);
  const [selectedSlot, setSelectedSlot] = useState('A');
  const [viewport, setViewport] = useState('desktop');
  const [activeRegionId, setActiveRegionId] = useState(null);

  const [redesignSection, setRedesignSection] = useState(REDESIGN_SECTIONS[0]);
  const [redesignHint, setRedesignHint] = useState('');
  const [generating, setGenerating] = useState(false);
  const [redesignErr, setRedesignErr] = useState(null);
  const [latestConcept, setLatestConcept] = useState(null);

  const sites = audit?.sites || [];
  const activeSite = sites.find((s) => s.slot === selectedSlot) || sites[0];
  const ai = activeSite?.aiEvaluation || {};
  const deviceAi = ai[viewport] || {};

  const screenshotUrl = useMemo(() => {
    if (!activeSite) return null;
    if (viewport === 'mobile') return activeSite.screenshots?.mobileUrl || activeSite.screenshots?.desktopUrl;
    if (viewport === 'tablet') return activeSite.screenshots?.tabletUrl || activeSite.screenshots?.desktopUrl;
    return activeSite.screenshots?.desktopUrl;
  }, [activeSite, viewport]);

  const regions = useMemo(
    () => (ai.visualRegions || []).filter((r) => !r.viewport || r.viewport === viewport),
    [ai.visualRegions, viewport]
  );

  const savedConcepts = Array.isArray(ai.redesignConcepts) ? ai.redesignConcepts : [];
  const displayedConcept =
    latestConcept && latestConcept.viewport === viewport
      ? latestConcept
      : savedConcepts.find((c) => c.viewport === viewport) || latestConcept || savedConcepts[0] || null;

  const handleGenerateRedesign = async (sectionOverride, hintOverride) => {
    if (!audit || !activeSite) return;
    setGenerating(true);
    setRedesignErr(null);
    try {
      const res = await auditsApi.generateRedesign(audit.id, activeSite.slot, {
        section: sectionOverride || redesignSection,
        viewport,
        issueHint: hintOverride ?? redesignHint,
      });
      setLatestConcept(res.concept);
      await reload?.();
    } catch (err) {
      setRedesignErr(err.message);
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="AI Visual Intelligence & Redesign Preview"
        subtitle="Inspect vision-detected screenshot regions, component inconsistencies, and generate AI redesign concepts."
      />

      {error && (
        <div className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
          {error}
        </div>
      )}

      {loading ? (
        <LoadingView variant="analysis" title="Loading Visual Intelligence..." />
      ) : !activeSite ? (
        <EmptyAuditState title="No Visual Analysis Yet" />
      ) : (
        <>
          <SiteSelectorBar
            auditId={audit?.id}
            sites={sites}
            selectedSlot={activeSite.slot}
            onSelectSlot={(s) => {
              setSelectedSlot(s);
              setActiveRegionId(null);
              setLatestConcept(null);
            }}
            rightControls={
              <div className="inline-flex rounded-full border border-black/[0.1] bg-white p-1 dark:border-white/[0.14] dark:bg-[#1d1d1f]">
                {[
                  { id: 'desktop', label: 'Desktop', icon: Monitor },
                  { id: 'tablet', label: 'Tablet', icon: Tablet },
                  { id: 'mobile', label: 'Mobile', icon: Smartphone },
                ].map((vp) => {
                  const Icon = vp.icon;
                  return (
                    <button
                      key={vp.id}
                      type="button"
                      onClick={() => {
                        setViewport(vp.id);
                        setActiveRegionId(null);
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ${
                        viewport === vp.id
                          ? 'bg-[#1d1d1f] text-white dark:bg-[#0071e3]'
                          : 'text-[#0000008f] dark:text-[#f5f5f7]/65'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {vp.label}
                    </button>
                  );
                })}
              </div>
            }
          />

          {/* Top Visual Intelligence Grid: Screenshot Region Annotator + Findings */}
          <div className="mb-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="rounded-2xl border border-black/[0.08] bg-white p-5 shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f] lg:col-span-7">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ScanEye className="h-4 w-4 text-[#0071e3] dark:text-[#2997ff]" />
                  <h2 className="text-sm font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    Annotated {viewport.toUpperCase()} Screenshot ({regions.length} hotspot{regions.length === 1 ? '' : 's'})
                  </h2>
                </div>
                <ScoreBadge score={activeSite.scores?.[viewport]?.visualDesign ?? null} size="sm" />
              </div>

              {screenshotUrl ? (
                <div className="relative overflow-hidden rounded-xl border border-black/[0.1] bg-[rgb(245,245,247)] dark:border-white/[0.12] dark:bg-black/60">
                  <img
                    src={screenshotUrl}
                    alt={`${activeSite.developerLabel} ${viewport}`}
                    className={`block w-full object-cover object-top ${viewport === 'mobile' ? 'mx-auto max-w-[340px]' : ''}`}
                  />
                  {regions.map((r, idx) => {
                    const isFocused = activeRegionId === r.id;
                    const boxCls = SEVERITY_BOX[r.severity] || SEVERITY_BOX.Medium;
                    return (
                      <button
                        key={r.id || idx}
                        type="button"
                        onClick={() => setActiveRegionId(isFocused ? null : r.id)}
                        title={`${r.label}: ${r.issue}`}
                        style={{
                          left: `${Math.min(88, Math.max(1, r.xPct ?? 5))}%`,
                          top: `${Math.min(88, Math.max(1, r.yPct ?? 5))}%`,
                          width: `${Math.min(92, Math.max(10, r.widthPct ?? 30))}%`,
                          height: `${Math.min(70, Math.max(8, r.heightPct ?? 14))}%`,
                        }}
                        className={`absolute rounded-lg border-2 transition ${boxCls} ${
                          isFocused ? 'z-20 ring-4 ring-[#0071e3]/40' : 'z-10 opacity-85 hover:opacity-100'
                        }`}
                      >
                        <span className="absolute -top-5 left-0 rounded bg-[#1d1d1f] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white shadow">
                          #{idx + 1} {r.category}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="flex h-64 items-center justify-center rounded-xl border border-dashed border-black/[0.15] text-xs text-[#0000008f] dark:border-white/[0.15] dark:text-[#f5f5f7]/60">
                  Not Tested — no {viewport} screenshot captured
                </div>
              )}

              <p className="mt-3 text-xs text-[#0000008f] dark:text-[#f5f5f7]/70">
                {deviceAi.visualDesignSummary || ai.visualDesignSummary || 'Not Tested'}
              </p>
            </div>

            <div className="space-y-4 rounded-2xl border border-black/[0.08] bg-white p-5 shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f] lg:col-span-5">
              <div className="flex items-center justify-between border-b border-black/[0.06] pb-3 dark:border-white/[0.08]">
                <h3 className="text-sm font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  Detected Visual Regions &amp; Inconsistencies
                </h3>
                <span className="font-mono text-[11px] text-[#0000008f] dark:text-[#f5f5f7]/60">
                  {deviceAi.provider || ai.provider || 'Not Tested'}
                </span>
              </div>

              {regions.length > 0 ? (
                <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
                  {regions.map((r, idx) => (
                    <div
                      key={r.id || idx}
                      onClick={() => setActiveRegionId(r.id)}
                      className={`cursor-pointer rounded-xl border p-3 text-xs transition ${
                        activeRegionId === r.id
                          ? 'border-[#0071e3] bg-[#0071e3]/10 dark:border-[#2997ff]'
                          : 'border-black/[0.06] bg-[rgb(245,245,247)] dark:border-white/[0.08] dark:bg-black/45'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                          #{idx + 1} {r.label}
                        </span>
                        <span className="rounded-full bg-black/[0.08] px-2 py-0.5 text-[10px] font-semibold dark:bg-white/[0.1]">
                          {r.severity} • {r.category}
                        </span>
                      </div>
                      <p className="mt-1 text-[#0000008f] dark:text-[#f5f5f7]/75">{r.issue}</p>
                      {r.fix && (
                        <div className="mt-2 flex items-center justify-between gap-2">
                          <span className="text-[11px] text-emerald-700 dark:text-emerald-400">Fix: {r.fix}</span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setRedesignHint(r.issue);
                              handleGenerateRedesign(
                                viewport === 'mobile' ? 'Mobile Layout & Touch Targets' : 'Hero & Above-the-Fold',
                                r.issue
                              );
                            }}
                            className="shrink-0 rounded-full bg-[#0071e3] px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-[#0077ed]"
                          >
                            Redesign →
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-xl bg-[rgb(245,245,247)] p-4 text-xs text-[#0000008f] dark:bg-black/45 dark:text-[#f5f5f7]/65">
                  No major problematic visual regions flagged for {viewport}.
                </div>
              )}

              <div>
                <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
                  Component Inconsistencies
                </h4>
                {(ai.componentInconsistencies || []).length > 0 ? (
                  <ul className="space-y-1.5 text-xs">
                    {ai.componentInconsistencies.map((item, i) => (
                      <li key={i} className="rounded-lg bg-amber-500/10 px-3 py-2 text-amber-800 dark:text-amber-300">
                        {item}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-emerald-700 dark:text-emerald-400">
                    Component spacing, typography, and radii appear consistent.
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* AI Redesign Preview Studio */}
          <div className="rounded-2xl border border-black/[0.08] bg-white p-6 shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f]">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.06] pb-4 dark:border-white/[0.08]">
              <div>
                <div className="flex items-center gap-2">
                  <Wand2 className="h-4 w-4 text-[#0071e3] dark:text-[#2997ff]" />
                  <h2 className="text-base font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    AI Redesign Preview Concept Studio
                  </h2>
                </div>
                <p className="mt-1 text-xs text-[#0000008f] dark:text-[#f5f5f7]/65">
                  Select a problematic section to generate a side-by-side design concept (conceptual suggestion only — never auto-deployed).
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={redesignSection}
                  onChange={(e) => setRedesignSection(e.target.value)}
                  className="rounded-xl border border-black/[0.1] bg-[rgb(245,245,247)] px-3 py-2 text-xs text-[#1d1d1f] dark:border-white/[0.14] dark:bg-black/60 dark:text-[#f5f5f7]"
                >
                  {REDESIGN_SECTIONS.map((sec) => (
                    <option key={sec} value={sec}>
                      {sec}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={redesignHint}
                  onChange={(e) => setRedesignHint(e.target.value)}
                  placeholder="Optional issue focus..."
                  className="rounded-xl border border-black/[0.1] bg-[rgb(245,245,247)] px-3 py-2 text-xs text-[#1d1d1f] dark:border-white/[0.14] dark:bg-black/60 dark:text-[#f5f5f7]"
                />
                <button
                  type="button"
                  onClick={() => handleGenerateRedesign()}
                  disabled={generating}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#0071e3] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0077ed] disabled:opacity-50"
                >
                  {generating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                  {generating ? 'Generating Concept...' : 'Generate Redesign Preview'}
                </button>
              </div>
            </div>

            {redesignErr && (
              <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
                {redesignErr}
              </div>
            )}

            {displayedConcept ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/40 bg-amber-50/70 px-4 py-2.5 text-xs text-amber-900 dark:border-amber-600/40 dark:bg-amber-950/40 dark:text-amber-200">
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <Info className="h-4 w-4 shrink-0" />
                    {displayedConcept.disclaimer}
                  </span>
                  <span className="font-mono text-[11px] font-semibold">
                    {displayedConcept.expectedImpact}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                  <div className="rounded-xl border border-black/[0.08] bg-[rgb(245,245,247)] p-4 dark:border-white/[0.1] dark:bg-black/50">
                    <div className="mb-2 text-xs font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                      Original Captured Screenshot ({displayedConcept.viewport})
                    </div>
                    {displayedConcept.originalScreenshotUrl || screenshotUrl ? (
                      <img
                        src={displayedConcept.originalScreenshotUrl || screenshotUrl}
                        alt="Original website capture"
                        className="h-72 w-full rounded-lg border border-black/[0.08] object-cover object-top dark:border-white/[0.1]"
                      />
                    ) : (
                      <div className="flex h-72 items-center justify-center text-xs text-[#0000008f]">Not Tested</div>
                    )}
                  </div>

                  <div className="rounded-xl border border-[#0071e3]/30 bg-[rgb(245,245,247)] p-4 dark:border-[#2997ff]/30 dark:bg-black/50">
                    <div className="mb-2 flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#0071e3] dark:text-[#2997ff]">
                        Suggested AI Redesign Concept — {displayedConcept.section}
                      </span>
                      <span className="font-mono text-[10px] text-[#0000008f] dark:text-[#f5f5f7]/60">
                        {displayedConcept.provider}
                      </span>
                    </div>
                    <iframe
                      title={displayedConcept.title}
                      sandbox="allow-same-origin"
                      srcDoc={displayedConcept.redesignedHtml}
                      className="h-72 w-full rounded-lg border border-black/[0.08] bg-white dark:border-white/[0.1]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 rounded-xl bg-[rgb(245,245,247)] p-4 text-xs dark:bg-black/50 md:grid-cols-2">
                  <div>
                    <div className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                      {displayedConcept.title}
                    </div>
                    <p className="mt-1 text-[#0000008f] dark:text-[#f5f5f7]/75">{displayedConcept.summary}</p>
                  </div>
                  <div>
                    <div className="mb-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
                      Explanation of Improvements
                    </div>
                    <ul className="space-y-1">
                      {(displayedConcept.improvementsApplied || []).map((imp, idx) => (
                        <li key={idx} className="flex items-start gap-1.5 text-[#1d1d1f] dark:text-[#f5f5f7]/85">
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                          <span>{imp}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-black/[0.15] p-8 text-center text-xs text-[#0000008f] dark:border-white/[0.15] dark:text-[#f5f5f7]/60">
                Choose a problematic section above and click <strong>Generate Redesign Preview</strong> to view a live side-by-side concept.
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

