import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, Trash2, Play, ShieldCheck, AlertTriangle, Loader2, SlidersHorizontal } from 'lucide-react';
import { PageHeader } from '../components/layout/PageHeader';
import { LoadingBanner } from '../components/common/LoadingView';
import { validatePublicUrl } from '../utils/urlValidation';
import { auditsApi } from '../api/auditsApi';
import { useEvaluationSettings } from '../context/EvaluationSettingsContext';

const SLOTS = ['A', 'B', 'C', 'D', 'E'];

const buildEntries = (count) =>
  SLOTS.slice(0, count).map((slot) => ({
    slot,
    developerLabel: '',
    url: '',
  }));

export function NewAuditPage() {
  const navigate = useNavigate();
  const { activeParameters, enabledCount, settings, evaluationConfig } = useEvaluationSettings();
  const [title, setTitle] = useState('UI/UX Benchmark Comparison');
  const [entries, setEntries] = useState(() => buildEntries(5));
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [pipelineStage, setPipelineStage] = useState('');

  const handleFieldChange = (index, field, value) => {
    setEntries((prev) => prev.map((item, idx) => (idx === index ? { ...item, [field]: value } : item)));
    setErrors((prev) => {
      const next = { ...prev };
      delete next[index];
      return next;
    });
  };

  const handleModeChange = (targetCount) => {
    setErrors({});
    setEntries((prev) => {
      if (targetCount === 1) {
        return [
          {
            slot: 'A',
            developerLabel: prev[0]?.developerLabel || '',
            url: prev[0]?.url || '',
          },
        ];
      }
      return SLOTS.slice(0, targetCount).map((slot, idx) => ({
        slot,
        developerLabel: prev[idx]?.developerLabel || '',
        url: prev[idx]?.url || '',
      }));
    });
    setTitle((prev) => {
      if (targetCount === 1 && prev === 'UI/UX Benchmark Comparison') return 'Single Website UI/UX Audit';
      if (targetCount > 1 && prev === 'Single Website UI/UX Audit') return 'UI/UX Benchmark Comparison';
      return prev;
    });
  };

  const handleAddWebsite = () => {
    if (entries.length >= 5) return;
    const nextSlot = SLOTS[entries.length];
    setEntries((prev) => [
      ...prev,
      { slot: nextSlot, developerLabel: '', url: '' },
    ]);
  };

  const handleRemoveWebsite = (index) => {
    if (entries.length <= 1) return;
    const remaining = entries.filter((_, idx) => idx !== index);
    const relabeled = remaining.map((item, idx) => ({
      ...item,
      slot: SLOTS[idx],
    }));
    setEntries(relabeled);
    setErrors({});
  };

  const validateAll = () => {
    const nextErrors = {};
    const seenUrls = new Set();
    const normalizedEntries = [];

    entries.forEach((entry, idx) => {
      if (!entry.developerLabel.trim()) {
        nextErrors[idx] = 'Developer label is required.';
        return;
      }
      const res = validatePublicUrl(entry.url);
      if (!res.valid) {
        nextErrors[idx] = res.error;
        return;
      }
      if (seenUrls.has(res.normalizedUrl)) {
        nextErrors[idx] = 'Duplicate website URL. Each slot must be unique.';
        return;
      }
      seenUrls.add(res.normalizedUrl);
      normalizedEntries.push({
        slot: entry.slot,
        developerLabel: entry.developerLabel.trim(),
        url: res.normalizedUrl,
      });
    });

    setErrors(nextErrors);
    return { valid: Object.keys(nextErrors).length === 0, normalizedEntries };
  };

  const handleStartAnalysis = async (e) => {
    e.preventDefault();
    setSubmitError(null);
    const { valid, normalizedEntries } = validateAll();
    if (!valid) return;

    setSubmitting(true);
    try {
      setPipelineStage('Submitting URLs & validating SSRF policy...');
      const created = await auditsApi.createAudit({
        title: title.trim() || (normalizedEntries.length === 1 ? 'Single Website UI/UX Audit' : 'UI/UX Benchmark Comparison'),
        sites: normalizedEntries,
        evaluationConfig,
      });
      const auditId = created?.audit?.id || created?.id;

      setPipelineStage('Capturing 1440px desktop, 390px mobile, 768px tablet & 360px small-mobile screenshots...');
      await auditsApi.captureScreenshots(auditId, (progressAudit) => {
        const done = (progressAudit?.sites || []).filter((s) => s.status === 'captured').length;
        const total = (progressAudit?.sites || []).length;
        setPipelineStage(`Capturing screenshots (${done}/${total} sites captured)...`);
      });

      setPipelineStage('Running independent Desktop & Mobile Lighthouse, axe-core, and Vision AI audits...');
      await auditsApi.runAnalysis(
        auditId,
        (progressAudit) => {
          const done = (progressAudit?.sites || []).filter(
            (s) => s.status === 'completed' || s.status === 'failed'
          ).length;
          const total = (progressAudit?.sites || []).length;
          setPipelineStage(
            `Analyzing Desktop & Mobile performance, accessibility & UX (${done}/${total} sites completed)...`
          );
        },
        evaluationConfig
      );

      navigate(`/audits/${auditId}/compare`);
    } catch (err) {
      setSubmitError(err.message);
    } finally {
      setSubmitting(false);
      setPipelineStage('');
    }
  };

  return (
    <div>
      <PageHeader
        title="Website URL Input"
        subtitle="Audit 1 website standalone or evaluate up to 5 developer websites (A–E) across 8 weighted UI/UX parameters."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-full border border-black/[0.1] bg-white p-1 dark:border-white/[0.14] dark:bg-[#1d1d1f]">
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleModeChange(1)}
                className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
                  entries.length === 1
                    ? 'bg-[#1d1d1f] text-white dark:bg-[#0071e3]'
                    : 'text-[#0000008f] hover:text-[#1d1d1f] dark:text-[#f5f5f7]/65 dark:hover:text-[#f5f5f7]'
                }`}
              >
                Single (1)
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleModeChange(entries.length >= 2 && entries.length < 5 ? entries.length : 4)}
                className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
                  entries.length >= 2 && entries.length <= 4
                    ? 'bg-[#1d1d1f] text-white dark:bg-[#0071e3]'
                    : 'text-[#0000008f] hover:text-[#1d1d1f] dark:text-[#f5f5f7]/65 dark:hover:text-[#f5f5f7]'
                }`}
              >
                Compare (2–4)
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleModeChange(5)}
                className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
                  entries.length === 5
                    ? 'bg-[#1d1d1f] text-white dark:bg-[#0071e3]'
                    : 'text-[#0000008f] hover:text-[#1d1d1f] dark:text-[#f5f5f7]/65 dark:hover:text-[#f5f5f7]'
                }`}
              >
                All 5 (A–E)
              </button>
            </div>

            {entries.length < 5 && (
              <button
                type="button"
                onClick={handleAddWebsite}
                disabled={submitting}
                className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.1] bg-white px-3.5 py-2 text-xs font-medium text-[#1d1d1f] shadow-sm hover:bg-black/[0.04] disabled:opacity-50 dark:border-white/[0.14] dark:bg-[#1d1d1f] dark:text-[#f5f5f7] dark:hover:bg-white/[0.08]"
              >
                <Plus className="h-4 w-4" />
                Add Website ({entries.length}/5)
              </button>
            )}
          </div>
        }
      />

      <form onSubmit={handleStartAnalysis} className="space-y-6">
        {/* Audit Title */}
        <div className="rounded-2xl border border-black/[0.08] bg-white p-5 shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f]">
          <label className="block text-xs font-semibold uppercase tracking-wide text-[#0000008f] dark:text-[#f5f5f7]/60">
            Evaluation Title
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g., Sprint 14 Landing Page Evaluation"
            className="mt-2 w-full rounded-xl border border-black/[0.1] bg-[rgb(245,245,247)] px-3.5 py-2.5 text-sm text-[#1d1d1f] focus:border-[#0071e3] focus:bg-white focus:outline-none dark:border-white/[0.14] dark:bg-black/60 dark:text-[#f5f5f7] dark:focus:bg-[#141416]"
          />
        </div>

        {/* Active Parameters Banner */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-black/[0.08] bg-white px-5 py-3.5 text-xs shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
              <SlidersHorizontal className="h-3.5 w-3.5 text-[#0071e3] dark:text-[#2997ff]" />
              Active Criteria ({enabledCount}/8):
            </span>
            {activeParameters.map((p) => (
              <span
                key={p.key}
                className="rounded-full bg-[rgb(245,245,247)] px-2.5 py-0.5 font-mono text-[11px] text-[#1d1d1f] dark:bg-white/[0.08] dark:text-[#f5f5f7]"
              >
                {p.shortLabel} {p.percent}%
              </span>
            ))}
            <span className="text-[#0000008f] dark:text-[#f5f5f7]/60">
              • Desktop {settings.desktopWeightPct}% / Mobile {100 - settings.desktopWeightPct}%
            </span>
          </div>
          <Link
            to="/settings"
            className="rounded-full border border-black/[0.1] px-3 py-1 text-[11px] font-semibold text-[#0071e3] hover:bg-[#0071e3]/10 dark:border-white/[0.14] dark:text-[#2997ff]"
          >
            Adjust Parameters →
          </Link>
        </div>

        {/* 1-5 Website Cards */}
        <div className={`grid grid-cols-1 gap-4 ${entries.length === 1 ? 'max-w-2xl' : 'md:grid-cols-2'}`}>
          {entries.map((entry, idx) => (
            <div
              key={entry.slot}
              className={`rounded-2xl border bg-white p-5 shadow-card transition dark:bg-[#1d1d1f] ${
                errors[idx]
                  ? 'border-rose-400 ring-1 ring-rose-500/20 dark:border-rose-600'
                  : 'border-black/[0.08] dark:border-white/[0.12]'
              }`}
            >
              <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#1d1d1f] text-xs font-bold text-white dark:bg-[#0071e3]">
                    {entry.slot}
                  </span>
                  <div>
                    <h3 className="text-sm font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                      Website {entry.slot} – Developer {entry.slot} URL
                    </h3>
                    <p className="text-[11px] text-[#0000008f] dark:text-[#f5f5f7]/55">8-parameter UI/UX &amp; Core Web Vitals audit</p>
                  </div>
                </div>

                {entries.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleRemoveWebsite(idx)}
                    disabled={submitting}
                    className="rounded-full p-1.5 text-[#0000008f] hover:bg-rose-50 hover:text-rose-600 dark:text-[#f5f5f7]/60 dark:hover:bg-rose-950/40"
                    title="Remove website"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-[#1d1d1f] dark:text-[#f5f5f7]/80">
                    Developer Label
                  </label>
                  <input
                    type="text"
                    value={entry.developerLabel}
                    onChange={(e) => handleFieldChange(idx, 'developerLabel', e.target.value)}
                    placeholder={`Enter developer name (e.g. Developer ${entry.slot})`}
                    className="mt-1 w-full rounded-xl border border-black/[0.1] bg-[rgb(245,245,247)] px-3 py-2 text-sm text-[#1d1d1f] focus:border-[#0071e3] focus:bg-white focus:outline-none dark:border-white/[0.14] dark:bg-black/60 dark:text-[#f5f5f7] dark:focus:bg-[#141416]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#1d1d1f] dark:text-[#f5f5f7]/80">
                    Public Website URL
                  </label>
                  <input
                    type="text"
                    value={entry.url}
                    onChange={(e) => handleFieldChange(idx, 'url', e.target.value)}
                    placeholder="https://example.com"
                    className="mt-1 w-full rounded-xl border border-black/[0.1] bg-[rgb(245,245,247)] px-3 py-2 font-mono text-xs text-[#1d1d1f] focus:border-[#0071e3] focus:bg-white focus:outline-none dark:border-white/[0.14] dark:bg-black/60 dark:text-[#f5f5f7] dark:focus:bg-[#141416]"
                  />
                </div>

                {errors[idx] && (
                  <p className="flex items-center gap-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    {errors[idx]}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>

        {submitError && (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
            <strong>Analysis Error:</strong> {submitError}
          </div>
        )}

        <div className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-black/[0.08] bg-white p-5 shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f] sm:flex-row sm:items-center">
          <div className="flex items-center gap-2.5 text-xs text-[#0000008f] dark:text-[#f5f5f7]/65">
            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-500" />
            <span>
              SSRF guard active: localhost, internal networks, and private IP ranges are automatically blocked.
            </span>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#1d1d1f] px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-black disabled:opacity-60 dark:bg-[#0071e3] dark:hover:bg-[#0077ed] sm:w-auto"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
            {submitting ? 'Running 8-Parameter Audit...' : 'Start Analysis'}
          </button>
        </div>

        {submitting && (
          <LoadingBanner
            title="Running Automated UI/UX Benchmark Pipeline..."
            subtitle={pipelineStage}
          />
        )}
      </form>
    </div>
  );
}
