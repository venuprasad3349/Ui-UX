import React, { useState } from 'react';
import { useParams } from 'react-router-dom';
import { ShieldCheck, Keyboard, Info, Monitor, Tablet, Smartphone } from 'lucide-react';
import { useAuditDetail } from '../hooks/useAuditDetail';
import { PageHeader } from '../components/layout/PageHeader';
import { SiteSelectorBar } from '../components/common/SiteSelectorBar';
import { EmptyAuditState } from '../components/common/EmptyAuditState';
import { LoadingView } from '../components/common/LoadingView';
import { ScoreBadge } from '../components/common/ScoreBadge';

const DEFAULT_WCAG_NOTE =
  'Automated axe-core and Playwright keyboard checks validate deterministic rules (color contrast, labels, alt text, landmarks, tab order, and focus visibility). Automated testing does not replace a full manual WCAG 2.1/2.2 AA compliance assessment.';

export function AccessibilityReportPage() {
  const { id } = useParams();
  const { audit, loading, error } = useAuditDetail(id);
  const [selectedSlot, setSelectedSlot] = useState('A');
  const [device, setDevice] = useState('desktop');

  const sites = audit?.sites || [];
  const activeSite = sites.find((s) => s.slot === selectedSlot) || sites[0];
  const devMetrics = activeSite?.objectiveMetrics?.[device] || {};
  const axe = devMetrics.axe || {};
  const keyboard = devMetrics.keyboard || {};

  return (
    <div>
      <PageHeader
        title="Accessibility & Keyboard Intelligence"
        subtitle="axe-core automated WCAG checks, Playwright keyboard tab-order & focus visibility tests, and semantic HTML diagnostics."
      />

      {error && (
        <div className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Explicit Automated vs Full WCAG Disclaimer */}
      <div className="mb-6 flex items-start gap-3 rounded-2xl border border-[#0071e3]/30 bg-[#0071e3]/5 px-5 py-4 text-xs text-[#1d1d1f] dark:border-[#2997ff]/30 dark:bg-[#2997ff]/10 dark:text-[#f5f5f7]">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#0071e3] dark:text-[#2997ff]" />
        <div>
          <strong className="block font-semibold">Scope Notice — Automated Accessibility Checks vs. Full WCAG Compliance</strong>
          <p className="mt-1 text-[#0000008f] dark:text-[#f5f5f7]/75">
            {keyboard.wcagDisclaimer || DEFAULT_WCAG_NOTE}
          </p>
        </div>
      </div>

      {loading ? (
        <LoadingView variant="analysis" title="Loading Accessibility Report..." />
      ) : !activeSite ? (
        <EmptyAuditState title="No Accessibility Data Yet" />
      ) : (
        <>
          <SiteSelectorBar
            auditId={audit?.id}
            sites={sites}
            selectedSlot={activeSite.slot}
            onSelectSlot={setSelectedSlot}
            rightControls={
              <div className="inline-flex rounded-full border border-black/[0.1] bg-white p-1 dark:border-white/[0.14] dark:bg-[#1d1d1f]">
                {[
                  { id: 'desktop', label: 'Desktop', icon: Monitor },
                  { id: 'tablet', label: 'Tablet', icon: Tablet },
                  { id: 'mobile', label: 'Mobile', icon: Smartphone },
                ].map((tab) => {
                  const Icon = tab.icon;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setDevice(tab.id)}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ${
                        device === tab.id
                          ? 'bg-[#1d1d1f] text-white dark:bg-[#0071e3]'
                          : 'text-[#0000008f] dark:text-[#f5f5f7]/65'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            }
          />

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Automated axe-core Findings */}
            <div className="space-y-4 rounded-2xl border border-black/[0.08] bg-white p-5 shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f]">
              <div className="flex items-center justify-between border-b border-black/[0.06] pb-3 dark:border-white/[0.08]">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-[#0071e3]" />
                  <h2 className="text-sm font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    axe-core Automated Audit ({device})
                  </h2>
                </div>
                <ScoreBadge score={axe.tested ? axe.accessibilityScore : null} size="sm" />
              </div>

              {!axe.tested ? (
                <div className="rounded-xl bg-[rgb(245,245,247)] p-5 text-xs text-[#0000008f] dark:bg-black/45 dark:text-[#f5f5f7]/60">
                  Not Tested — {axe.error || 'axe-core did not complete for this viewport.'}
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 text-xs">
                    <div className="rounded-xl bg-[rgb(245,245,247)] p-3 dark:bg-black/45">
                      <div className="text-[10px] text-[#0000008f] dark:text-[#f5f5f7]/60">Violations</div>
                      <div className="mt-1 font-mono text-base font-bold">{axe.violationsCount ?? 0}</div>
                    </div>
                    <div className="rounded-xl bg-[rgb(245,245,247)] p-3 dark:bg-black/45">
                      <div className="text-[10px] text-[#0000008f] dark:text-[#f5f5f7]/60">Contrast</div>
                      <div className="mt-1 font-mono text-base font-bold">{axe.contrastIssues ?? 0}</div>
                    </div>
                    <div className="rounded-xl bg-[rgb(245,245,247)] p-3 dark:bg-black/45">
                      <div className="text-[10px] text-[#0000008f] dark:text-[#f5f5f7]/60">Missing Labels</div>
                      <div className="mt-1 font-mono text-base font-bold">{axe.missingLabels ?? 0}</div>
                    </div>
                    <div className="rounded-xl bg-[rgb(245,245,247)] p-3 dark:bg-black/45">
                      <div className="text-[10px] text-[#0000008f] dark:text-[#f5f5f7]/60">Missing Alt</div>
                      <div className="mt-1 font-mono text-base font-bold">{axe.missingAltText ?? 0}</div>
                    </div>
                  </div>

                  <div>
                    <h3 className="mb-2 text-xs font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                      Top Automated Violations
                    </h3>
                    {(axe.topViolations || []).length > 0 ? (
                      <ul className="space-y-2 text-xs">
                        {axe.topViolations.map((v, i) => (
                          <li key={i} className="rounded-xl bg-[rgb(245,245,247)] p-3 dark:bg-black/45">
                            <div className="flex items-center justify-between font-mono text-[11px]">
                              <span className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">{v.id}</span>
                              <span className="uppercase text-amber-600 dark:text-amber-400">{v.impact}</span>
                            </div>
                            <p className="mt-1 text-[#0000008f] dark:text-[#f5f5f7]/75">{v.description}</p>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-xs text-emerald-600 dark:text-emerald-400">
                        Zero automated axe-core violations triggered in this run.
                      </p>
                    )}
                  </div>
                </>
              )}
            </div>

            {/* Keyboard & Semantic HTML Testing */}
            <div className="space-y-4 rounded-2xl border border-black/[0.08] bg-white p-5 shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f]">
              <div className="flex items-center justify-between border-b border-black/[0.06] pb-3 dark:border-white/[0.08]">
                <div className="flex items-center gap-2">
                  <Keyboard className="h-4 w-4 text-[#0071e3]" />
                  <h2 className="text-sm font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    Keyboard Accessibility &amp; Semantic HTML ({device})
                  </h2>
                </div>
                <ScoreBadge score={keyboard.tested ? keyboard.keyboardScore : null} size="sm" />
              </div>

              {!keyboard.tested ? (
                <div className="rounded-xl bg-[rgb(245,245,247)] p-5 text-xs text-[#0000008f] dark:bg-black/45 dark:text-[#f5f5f7]/60">
                  Keyboard Focus Test: <strong>Not Tested</strong> for {device}. Re-run analysis to capture live Tab-key navigation and focus ring diagnostics.
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-4">
                    <div className="rounded-xl bg-[rgb(245,245,247)] p-3 dark:bg-black/45">
                      <div className="text-[10px] text-[#0000008f] dark:text-[#f5f5f7]/60">Tab Stops</div>
                      <div className="mt-1 font-mono text-base font-bold">{keyboard.focusStopsTested ?? 0}</div>
                    </div>
                    <div className="rounded-xl bg-[rgb(245,245,247)] p-3 dark:bg-black/45">
                      <div className="text-[10px] text-[#0000008f] dark:text-[#f5f5f7]/60">Focus Visible</div>
                      <div className="mt-1 font-mono text-base font-bold">
                        {keyboard.focusVisibilityRate !== null ? `${keyboard.focusVisibilityRate}%` : 'Not Tested'}
                      </div>
                    </div>
                    <div className="rounded-xl bg-[rgb(245,245,247)] p-3 dark:bg-black/45">
                      <div className="text-[10px] text-[#0000008f] dark:text-[#f5f5f7]/60">Skip Link</div>
                      <div className="mt-1 font-mono text-sm font-semibold">{keyboard.hasSkipLink ? 'Present' : 'Missing'}</div>
                    </div>
                    <div className="rounded-xl bg-[rgb(245,245,247)] p-3 dark:bg-black/45">
                      <div className="text-[10px] text-[#0000008f] dark:text-[#f5f5f7]/60">Focus Trap</div>
                      <div className="mt-1 font-mono text-sm font-semibold">{keyboard.hasFocusTrap ? 'Detected' : 'None'}</div>
                    </div>
                  </div>

                  {keyboard.semanticHtml && (
                    <div className="rounded-xl bg-[rgb(245,245,247)] p-3 text-xs dark:bg-black/45">
                      <div className="mb-1 font-semibold">Semantic Landmarks &amp; Headings</div>
                      <div className="flex flex-wrap gap-2 font-mono text-[11px]">
                        <span>lang: {keyboard.semanticHtml.hasLang ? 'yes' : 'no'}</span>
                        <span>• main: {keyboard.semanticHtml.landmarks?.main ?? 0}</span>
                        <span>• nav: {keyboard.semanticHtml.landmarks?.nav ?? 0}</span>
                        <span>• h1: {keyboard.semanticHtml.h1Count ?? 0}</span>
                        <span>• skipped headings: {keyboard.semanticHtml.skippedHeadingLevels ?? 0}</span>
                      </div>
                    </div>
                  )}

                  {(keyboard.tabStops || []).length > 0 && (
                    <div>
                      <h3 className="mb-2 text-xs font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                        Sampled Tab Order Sequence
                      </h3>
                      <div className="max-h-48 space-y-1.5 overflow-y-auto text-xs">
                        {keyboard.tabStops.map((stop) => (
                          <div key={stop.step} className="flex items-center justify-between rounded-lg bg-[rgb(245,245,247)] px-3 py-1.5 dark:bg-black/45">
                            <span className="truncate font-mono">
                              #{stop.step} &lt;{stop.tag}&gt; {stop.label}
                            </span>
                            <span className={`shrink-0 font-semibold ${stop.hasFocusIndicator ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                              {stop.hasFocusIndicator ? 'Focus Visible' : 'No Ring'}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

