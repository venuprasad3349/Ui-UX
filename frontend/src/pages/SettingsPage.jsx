import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  SlidersHorizontal,
  RotateCcw,
  Sparkles,
  Check,
  PlusCircle,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { PageHeader } from '../components/layout/PageHeader';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import {
  ALL_EVALUATION_PARAMETERS,
  useEvaluationSettings,
} from '../context/EvaluationSettingsContext';

export function SettingsPage() {
  const { settings, resetDefaults, applyCustomSettings } = useEvaluationSettings();

  const [draft, setDraft] = useState(settings);
  const [confirmSaveOpen, setConfirmSaveOpen] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const enabledParams = useMemo(
    () => ALL_EVALUATION_PARAMETERS.filter((p) => draft.parameters[p.key]?.enabled),
    [draft]
  );

  const enabledCount = enabledParams.length;
  const totalWeight = useMemo(
    () =>
      enabledParams.reduce((sum, p) => sum + Number(draft.parameters[p.key]?.weight || 0), 0),
    [enabledParams, draft]
  );

  const isExact100 = totalWeight === 100;
  const hasUnsavedChanges = JSON.stringify(draft) !== JSON.stringify(settings);

  const handleToggleParam = (key) => {
    setSavedNotice(false);
    setDraft((prev) => {
      const current = prev.parameters[key]?.enabled;
      const currentCount = Object.values(prev.parameters).filter((p) => p.enabled).length;
      if (current && currentCount <= 1) return prev;
      return {
        ...prev,
        parameters: {
          ...prev.parameters,
          [key]: { ...prev.parameters[key], enabled: !current },
        },
      };
    });
  };

  const handleWeightChange = (key, value) => {
    setSavedNotice(false);
    const clamped = Math.max(0, Math.min(100, Number(value) || 0));
    setDraft((prev) => ({
      ...prev,
      parameters: {
        ...prev.parameters,
        [key]: { ...prev.parameters[key], weight: clamped },
      },
    }));
  };

  const handleSelectAll = () => {
    setSavedNotice(false);
    setDraft((prev) => {
      const nextParams = {};
      for (const p of ALL_EVALUATION_PARAMETERS) {
        nextParams[p.key] = { ...prev.parameters[p.key], enabled: true };
      }
      return { ...prev, parameters: nextParams };
    });
  };

  const handleBalanceTo100 = () => {
    setSavedNotice(false);
    setDraft((prev) => {
      const keys = ALL_EVALUATION_PARAMETERS.filter((p) => prev.parameters[p.key]?.enabled).map(
        (p) => p.key
      );
      const sum = keys.reduce((acc, k) => acc + (prev.parameters[k]?.weight || 0), 0);
      const nextParams = { ...prev.parameters };
      if (sum <= 0) {
        const even = Math.floor(100 / keys.length);
        keys.forEach((k, idx) => {
          nextParams[k] = {
            ...nextParams[k],
            weight: idx === keys.length - 1 ? 100 - even * (keys.length - 1) : even,
          };
        });
      } else {
        let running = 0;
        keys.forEach((k, idx) => {
          const val =
            idx === keys.length - 1
              ? 100 - running
              : Math.round(((prev.parameters[k]?.weight || 0) / sum) * 100);
          running += val;
          nextParams[k] = { ...nextParams[k], weight: Math.max(0, val) };
        });
      }
      return { ...prev, parameters: nextParams };
    });
  };

  const handleConfirmSave = () => {
    applyCustomSettings(draft);
    setConfirmSaveOpen(false);
    setSavedNotice(true);
  };

  return (
    <div>
      <PageHeader
        title="Evaluation Settings"
        subtitle="Check the parameters you want to evaluate, adjust their weights to total 100%, and confirm to calculate scores."
        actions={
          <>
            <button
              type="button"
              onClick={() => setConfirmResetOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.1] bg-white px-4 py-2 text-xs font-medium text-[#1d1d1f] shadow-sm transition hover:bg-black/[0.04] dark:border-white/[0.14] dark:bg-[#1d1d1f] dark:text-[#f5f5f7] dark:hover:bg-white/[0.08]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Defaults
            </button>
            <Link
              to="/new"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#1d1d1f] px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-black dark:bg-[#0071e3] dark:hover:bg-[#0077ed]"
            >
              <PlusCircle className="h-4 w-4" />
              Evaluate Websites
            </Link>
          </>
        }
      />

      <div className="space-y-6">
        {/* Live Total Score Weight Bar + Confirm Action */}
        <div className="animate-apple-enter flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-black/[0.08] bg-white p-5 shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f]">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
              <SlidersHorizontal className="h-4 w-4 text-[#0071e3] dark:text-[#2997ff]" />
              Parameter Configuration
              {savedNotice && !hasUnsavedChanges && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="h-3 w-3" /> Confirmed
                </span>
              )}
            </div>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#0000008f] dark:text-[#f5f5f7]/65">
              <span>
                Selected: <strong>{enabledCount} of 8</strong> parameters
              </span>
              <span>•</span>
              <span
                className={`inline-flex items-center gap-1 font-mono font-semibold ${isExact100
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-amber-600 dark:text-amber-400'
                  }`}
              >
                {!isExact100 && <AlertTriangle className="h-3.5 w-3.5" />}
                Total Weight: {totalWeight}% {!isExact100 && '(Must equal 100%)'}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {enabledCount < 8 && (
              <button
                type="button"
                onClick={handleSelectAll}
                className="rounded-full border border-black/[0.1] bg-[rgb(245,245,247)] px-3.5 py-1.5 text-xs font-medium text-[#1d1d1f] hover:bg-black/[0.06] dark:border-white/[0.14] dark:bg-white/[0.08] dark:text-[#f5f5f7]"
              >
                Select All (8)
              </button>
            )}
            {!isExact100 && (
              <button
                type="button"
                onClick={handleBalanceTo100}
                className="rounded-full border border-amber-400/50 bg-amber-50 px-3.5 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-600/50 dark:bg-amber-950/50 dark:text-amber-200"
              >
                Auto-Balance to 100%
              </button>
            )}
            <button
              type="button"
              disabled={!isExact100}
              onClick={() => setConfirmSaveOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#0071e3] px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-[#0077ed] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Confirm Parameters
            </button>
          </div>
        </div>

        {/* 8 Parameters Checklist + Weight Sliders */}
        <div className="animate-apple-enter rounded-2xl border border-black/[0.08] bg-white p-5 shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f]">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
              Select &amp; Adjust Evaluation Parameters ({enabledCount} Checked)
            </h2>
            <span className="font-mono text-xs font-semibold text-[#0000008f] dark:text-[#f5f5f7]/65">
              Total: {totalWeight}% / 100%
            </span>
          </div>

          <div className="space-y-3">
            {ALL_EVALUATION_PARAMETERS.map((param, idx) => {
              const state = draft.parameters[param.key] || {
                enabled: true,
                weight: param.defaultWeight,
              };

              return (
                <div
                  key={param.key}
                  className={`flex flex-col gap-3 rounded-2xl border p-4 transition sm:flex-row sm:items-center sm:justify-between ${state.enabled
                      ? 'border-black/[0.08] bg-[rgb(245,245,247)]/70 dark:border-white/[0.12] dark:bg-black/45'
                      : 'border-black/[0.05] bg-transparent opacity-55 dark:border-white/[0.06]'
                    }`}
                >
                  <label className="flex cursor-pointer items-center gap-3">
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={state.enabled}
                      onClick={() => handleToggleParam(param.key)}
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition ${state.enabled
                          ? 'border-[#0071e3] bg-[#0071e3] text-white'
                          : 'border-black/25 bg-white dark:border-white/25 dark:bg-[#1d1d1f]'
                        }`}
                    >
                      {state.enabled && <Check className="h-3.5 w-3.5" />}
                    </button>
                    <div>
                      <div className="text-sm font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                        {idx + 1}. {param.label}
                      </div>
                      <div className="text-[11px] text-[#0000008f] dark:text-[#f5f5f7]/60">
                        {state.enabled ? `Assigned weight: ${state.weight}%` : 'Excluded from evaluation'}
                      </div>
                    </div>
                  </label>

                  <div className="flex items-center gap-3 sm:w-72">
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      disabled={!state.enabled}
                      value={state.weight}
                      onChange={(e) => handleWeightChange(param.key, Number(e.target.value))}
                      className="flex-1 accent-[#0071e3] disabled:opacity-40"
                    />
                    <div className="flex w-20 items-center justify-end gap-1">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        disabled={!state.enabled}
                        value={state.weight}
                        onChange={(e) => handleWeightChange(param.key, Number(e.target.value))}
                        className="w-14 rounded-lg border border-black/[0.1] bg-white px-2 py-1 text-right font-mono text-xs text-[#1d1d1f] disabled:opacity-40 dark:border-white/[0.14] dark:bg-[#1d1d1f] dark:text-[#f5f5f7]"
                      />
                      <span className="text-xs text-[#0000008f] dark:text-[#f5f5f7]/60">%</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Desktop vs Mobile Overall Split */}
        <div className="animate-apple-enter rounded-2xl border border-black/[0.08] bg-white p-5 shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                <Sparkles className="h-4 w-4 text-[#0071e3] dark:text-[#2997ff]" />
                Desktop vs Mobile Overall Score Weight
              </div>
              <p className="mt-0.5 text-xs text-[#0000008f] dark:text-[#f5f5f7]/60">
                Overall Score = (Desktop × {(draft.desktopWeightPct / 100).toFixed(2)}) + (Mobile ×{' '}
                {((100 - draft.desktopWeightPct) / 100).toFixed(2)})
              </p>
            </div>
            <div className="flex items-center gap-3">
              <span className="font-mono text-xs font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                Desktop {draft.desktopWeightPct}% / Mobile {100 - draft.desktopWeightPct}%
              </span>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={draft.desktopWeightPct}
                onChange={(e) => {
                  setSavedNotice(false);
                  setDraft((prev) => ({
                    ...prev,
                    desktopWeightPct: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                  }));
                }}
                className="w-40 accent-[#0071e3]"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Confirm Parameters Modal */}
      <ConfirmDialog
        open={confirmSaveOpen}
        title={`Confirm ${enabledCount} Evaluation Parameter${enabledCount === 1 ? '' : 's'} (Total: ${totalWeight}%)?`}
        message={`Website scores will be calculated using: ${enabledParams
          .map((p) => `${p.shortLabel} (${draft.parameters[p.key]?.weight}%)`)
          .join(', ')} — with Desktop ${draft.desktopWeightPct}% / Mobile ${100 - draft.desktopWeightPct
          }% split.`}
        confirmLabel="Confirm & Apply"
        tone="primary"
        onCancel={() => setConfirmSaveOpen(false)}
        onConfirm={handleConfirmSave}
      />

      {/* Confirm Reset Modal */}
      <ConfirmDialog
        open={confirmResetOpen}
        title="Reset Evaluation Settings?"
        message="This will re-enable all 8 parameters and restore default weights (Total 100%) and Desktop/Mobile split (40% / 60%)."
        confirmLabel="Reset Defaults"
        tone="primary"
        onCancel={() => setConfirmResetOpen(false)}
        onConfirm={() => {
          resetDefaults();
          setConfirmResetOpen(false);
          setSavedNotice(true);
        }}
      />
    </div>
  );
}
