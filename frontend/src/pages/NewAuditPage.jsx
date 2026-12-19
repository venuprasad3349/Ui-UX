import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, Trash2, Play, AlertTriangle, Loader2, SlidersHorizontal } from 'lucide-react';
import { PageHeader } from '../components/layout/PageHeader';
import { LoadingBanner } from '../components/common/LoadingView';
import { AuditProgressPanel } from '../components/common/AuditProgressPanel';
import { validatePublicUrl } from '../utils/urlValidation';
import { auditsApi } from '../api/auditsApi';
import { useEvaluationSettings } from '../context/EvaluationSettingsContext';

const SLOTS = ['A', 'B', 'C', 'D', 'E'];

const buildEntries = (count) =>
  SLOTS.slice(0, count).map((slot) => ({
    slot,
    url: '',
  }));

function deriveSiteLabel(normalizedUrl) {
  try {
    const parsed = new URL(normalizedUrl);
    const host = parsed.hostname.replace(/^www\./i, '');
    const path = parsed.pathname && parsed.pathname !== '/' ? parsed.pathname.replace(/\/+$/, '') : '';
    return path && path.length <= 24 ? `${host}${path}` : host;
  } catch {
    return normalizedUrl;
  }
}

export function NewAuditPage() {
  const navigate = useNavigate();
  const { activeParameters, enabledCount, settings, evaluationConfig } = useEvaluationSettings();
  const [entries, setEntries] = useState(() => buildEntries(1));
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [pipelineStage, setPipelineStage] = useState('');
  const [liveProgress, setLiveProgress] = useState(null);

  const handleFieldChange = (index, field, value) => {
    setEntries((prev) => prev.map((item, idx) => (idx === index ? { ...item, [field]: value } : item)));
    setErrors((prev) => {
      const next = { ...prev };
      delete next[index];
      return next;
    });
  };

  const handleAddWebsite = () => {
    if (entries.length >= 5) return;
    const nextSlot = SLOTS[entries.length];
    setEntries((prev) => [...prev, { slot: nextSlot, url: '' }]);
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
        developerLabel: deriveSiteLabel(res.normalizedUrl),
        url: res.normalizedUrl,
      });
    });

    setErrors(nextErrors);
    return { valid: Object.keys(nextErrors).length === 0, normalizedEntries };
  };

  const handleStartAnalysis = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitError(null);
    const { valid, normalizedEntries } = validateAll();
    if (!valid) return;

    setSubmitting(true);
    setLiveProgress(null);
    try {
      setPipelineStage('Submitting URLs & validating SSRF policy...');
      const autoTitle =
        normalizedEntries.length === 1
          ? `${normalizedEntries[0].developerLabel} UI/UX Audit`
          : `Comparison: ${normalizedEntries.map((s) => s.developerLabel).join(' vs ')}`;
      const created = await auditsApi.createAudit({
        title: autoTitle.slice(0, 120),
        sites: normalizedEntries,
        evaluationConfig,
      });
      const auditId = created?.audit?.id || created?.id;

      setPipelineStage('Streaming live Playwright, Lighthouse, axe-core & Vision AI progress...');
      await auditsApi.runAnalysis(
        auditId,
        (progressAudit, snapshot) => {
          if (snapshot) {
            setLiveProgress(snapshot);
          } else if (progressAudit?.progress) {
            setLiveProgress(progressAudit.progress);
          }
          const done = (progressAudit?.sites || []).filter(
            (s) => s.status === 'completed' || s.status === 'failed'
          ).length;
          const total = (progressAudit?.sites || []).length;
          setPipelineStage(
            snapshot?.message ||
              `Auditing Desktop, Tablet & Mobile performance, accessibility & UX (${done}/${total} sites completed)...`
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
        title="New Audit"
        subtitle="Enter a website URL to audit, or add up to 5 sites to compare."
        actions={
          <button
            type="button"
            onClick={handleAddWebsite}
            disabled={submitting || entries.length >= 5}
            title={entries.length >= 5 ? 'Maximum 5 websites (A–E)' : 'Add another website (+1)'}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-black/[0.1] bg-white px-4 py-2 text-xs font-medium text-[#1d1d1f] shadow-sm transition hover:bg-black/[0.04] disabled:cursor-not-allowed disabled:opacity-45 dark:border-white/[0.14] dark:bg-[#1d1d1f] dark:text-[#f5f5f7] dark:hover:bg-white/[0.08]"
          >
            <Plus className="h-4 w-4" />
            Add Website ({entries.length}/5)
          </button>
        }
      />

      <form onSubmit={handleStartAnalysis} className="space-y-5">
        {/* Active Parameters Banner */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-black/[0.08] bg-white px-5 py-3.5 text-xs shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
              <SlidersHorizontal className="h-3.5 w-3.5 text-[#0071e3] dark:text-[#2997ff]" />
              Criteria ({enabledCount}/8):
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
            Configure →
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
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#1d1d1f] text-xs font-bold text-white dark:bg-[#0071e3]">
                    {entry.slot}
                  </span>
                  <h3 className="text-sm font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    Website {entry.slot}
                  </h3>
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

              <div className="space-y-2">
                <label className="block text-xs font-medium text-[#0000008f] dark:text-[#f5f5f7]/70">
                  Website URL
                </label>
                <input
                  type="text"
                  value={entry.url}
                  onChange={(e) => handleFieldChange(idx, 'url', e.target.value)}
                  placeholder="https://example.com"
                  className="w-full rounded-xl border border-black/[0.1] bg-[rgb(245,245,247)] px-3.5 py-2.5 font-mono text-xs text-[#1d1d1f] focus:border-[#0071e3] focus:bg-white focus:outline-none dark:border-white/[0.14] dark:bg-black/60 dark:text-[#f5f5f7] dark:focus:bg-[#141416]"
                />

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

        <div className={`flex items-center justify-end ${entries.length === 1 ? 'max-w-2xl' : ''}`}>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#1d1d1f] px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-black disabled:opacity-60 dark:bg-[#0071e3] dark:hover:bg-[#0077ed] sm:w-auto"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
            {submitting ? 'Running Audit...' : 'Start Analysis'}
          </button>
        </div>

        {submitting && (
          liveProgress ? (
            <AuditProgressPanel progress={liveProgress} sseConnected />
          ) : (
            <LoadingBanner
              title="Initializing Real-Time UI/UX Audit Pipeline..."
              subtitle={pipelineStage}
            />
          )
        )}
      </form>
    </div>
  );
}
