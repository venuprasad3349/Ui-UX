import React, { useState } from 'react';
import { useParams } from 'react-router-dom';
import { CheckCircle2, XCircle, MinusCircle, MousePointerClick, Monitor, Smartphone } from 'lucide-react';
import { useAuditDetail } from '../hooks/useAuditDetail';
import { PageHeader } from '../components/layout/PageHeader';
import { SiteSelectorBar } from '../components/common/SiteSelectorBar';
import { EmptyAuditState } from '../components/common/EmptyAuditState';
import { LoadingView } from '../components/common/LoadingView';
import { ScoreBadge } from '../components/common/ScoreBadge';

export function UxJourneyPage() {
  const { id } = useParams();
  const { audit, loading, error } = useAuditDetail(id);
  const [selectedSlot, setSelectedSlot] = useState('A');
  const [device, setDevice] = useState('desktop');

  const sites = audit?.sites || [];
  const activeSite = sites.find((s) => s.slot === selectedSlot) || sites[0];
  const journeys = activeSite?.objectiveMetrics?.uxJourneys || {};
  const activeJourney = journeys[device] || {};
  const steps = Array.isArray(activeJourney.steps) ? activeJourney.steps : [];

  return (
    <div>
      <PageHeader
        title="AI UX Journey Testing"
        subtitle="Automated Playwright user-flow simulation: navigation, CTAs, search interactions, form validation, and task completion rates."
      />

      {error && (
        <div className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
          {error}
        </div>
      )}

      {loading ? (
        <LoadingView variant="analysis" title="Loading UX Journey Telemetry..." />
      ) : !activeSite ? (
        <EmptyAuditState title="No UX Journey Data Yet" />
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
                  { id: 'desktop', label: 'Desktop Journey', icon: Monitor },
                  { id: 'mobile', label: 'Mobile Journey', icon: Smartphone },
                ].map((tab) => {
                  const Icon = tab.icon;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setDevice(tab.id)}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold ${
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

          <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-black/[0.08] bg-white p-5 shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f]">
              <div className="text-xs text-[#0000008f] dark:text-[#f5f5f7]/60">Overall Task Completion</div>
              <div className="mt-2 font-mono text-2xl font-bold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {typeof journeys.overallCompletionRate === 'number' ? `${journeys.overallCompletionRate}%` : 'Not Tested'}
              </div>
            </div>
            <div className="rounded-2xl border border-black/[0.08] bg-white p-5 shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f]">
              <div className="text-xs text-[#0000008f] dark:text-[#f5f5f7]/60">{device} Completion Rate</div>
              <div className="mt-2 flex items-center justify-between">
                <ScoreBadge score={activeJourney.taskCompletionRate ?? null} size="md" />
                <span className="font-mono text-xs text-[#0000008f] dark:text-[#f5f5f7]/65">
                  {activeJourney.passedCount ?? 0}/{activeJourney.attemptedCount ?? 0} passed
                </span>
              </div>
            </div>
            <div className="rounded-2xl border border-black/[0.08] bg-white p-5 shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f]">
              <div className="text-xs text-[#0000008f] dark:text-[#f5f5f7]/60">Non-Functional Buttons</div>
              <div className="mt-2 font-mono text-2xl font-bold text-rose-600 dark:text-rose-400">
                {activeJourney.tested ? activeJourney.nonFunctionalButtons?.length ?? 0 : 'Not Tested'}
              </div>
            </div>
            <div className="rounded-2xl border border-black/[0.08] bg-white p-5 shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f]">
              <div className="text-xs text-[#0000008f] dark:text-[#f5f5f7]/60">Form Validation Issues</div>
              <div className="mt-2 font-mono text-2xl font-bold text-amber-600 dark:text-amber-400">
                {activeJourney.tested ? activeJourney.formValidationIssues?.length ?? 0 : 'Not Tested'}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="rounded-2xl border border-black/[0.08] bg-white p-5 shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f] lg:col-span-7">
              <div className="mb-4 flex items-center gap-2 border-b border-black/[0.06] pb-3 dark:border-white/[0.08]">
                <MousePointerClick className="h-4 w-4 text-[#0071e3] dark:text-[#2997ff]" />
                <h2 className="text-sm font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  Playwright Journey Steps ({device})
                </h2>
              </div>

              {steps.length === 0 ? (
                <div className="rounded-xl bg-[rgb(245,245,247)] p-6 text-center text-xs text-[#0000008f] dark:bg-black/45 dark:text-[#f5f5f7]/60">
                  Not Tested — UX journey execution data unavailable for this audit. Re-run analysis to execute interactive Playwright journeys.
                </div>
              ) : (
                <div className="space-y-3">
                  {steps.map((step) => {
                    const Icon =
                      step.status === 'passed' ? CheckCircle2 : step.status === 'failed' ? XCircle : MinusCircle;
                    const badgeCls =
                      step.status === 'passed'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : step.status === 'failed'
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-slate-500';
                    return (
                      <div
                        key={step.id}
                        className="rounded-xl border border-black/[0.06] bg-[rgb(245,245,247)] p-3.5 text-xs dark:border-white/[0.08] dark:bg-black/45"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-2 font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                            <Icon className={`h-4 w-4 shrink-0 ${badgeCls}`} />
                            {step.name}
                          </span>
                          <span className="font-mono text-[11px] uppercase text-[#0000008f] dark:text-[#f5f5f7]/60">
                            {step.status} • {step.durationMs ?? 0}ms
                          </span>
                        </div>
                        <div className="mt-1 text-[#0000008f] dark:text-[#f5f5f7]/70">
                          <strong>Action:</strong> {step.action} ({step.target})
                        </div>
                        <div className="mt-1 font-mono text-[11px] text-[#1d1d1f]/80 dark:text-[#f5f5f7]/80">
                          Evidence: {step.evidence}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="space-y-4 rounded-2xl border border-black/[0.08] bg-white p-5 shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f] lg:col-span-5">
              <h3 className="text-sm font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                Execution Evidence &amp; Friction Details
              </h3>
              {(activeJourney.evidenceScreenshotUrl || activeSite.screenshots?.[`${device}Url`]) && (
                <img
                  src={activeJourney.evidenceScreenshotUrl || activeSite.screenshots?.[`${device}Url`]}
                  alt={`${device} UX journey evidence`}
                  className="max-h-64 w-full rounded-xl border border-black/[0.08] object-cover object-top dark:border-white/[0.1]"
                />
              )}

              <div>
                <h4 className="mb-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400">
                  Dead / Unresponsive Buttons
                </h4>
                {(activeJourney.nonFunctionalButtons || []).length > 0 ? (
                  <ul className="space-y-1.5 text-xs">
                    {activeJourney.nonFunctionalButtons.map((b, i) => (
                      <li key={i} className="rounded-lg bg-rose-500/10 px-3 py-2 text-rose-700 dark:text-rose-300">
                        <strong>{b.label}</strong>: {b.reason}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-[#0000008f] dark:text-[#f5f5f7]/65">No unresponsive buttons detected.</p>
                )}
              </div>

              <div>
                <h4 className="mb-1.5 text-xs font-semibold text-amber-600 dark:text-amber-400">
                  Broken Links &amp; Form Validation Findings
                </h4>
                {[...(activeJourney.brokenLinks || []), ...(activeJourney.formValidationIssues || [])].length > 0 ? (
                  <ul className="space-y-1.5 text-xs">
                    {(activeJourney.brokenLinks || []).map((l, i) => (
                      <li key={`bl-${i}`} className="rounded-lg bg-amber-500/10 px-3 py-2">
                        Broken link &ldquo;{l.text}&rdquo; ({l.href}): {l.reason}
                      </li>
                    ))}
                    {(activeJourney.formValidationIssues || []).map((f, i) => (
                      <li key={`fv-${i}`} className="rounded-lg bg-amber-500/10 px-3 py-2">
                        {f.issue}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-[#0000008f] dark:text-[#f5f5f7]/65">
                    No form validation or placeholder link issues logged.
                  </p>
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

