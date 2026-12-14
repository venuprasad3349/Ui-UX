import React from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';

export function ConfirmDialog({
  open,
  title = 'Confirm Action',
  message = 'Are you sure you want to continue?',
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'danger',
  loading = false,
  onConfirm,
  onCancel,
}) {
  if (!open) return null;

  const confirmClasses =
    tone === 'danger'
      ? 'bg-rose-600 text-white hover:bg-rose-700'
      : 'bg-[#1d1d1f] text-white hover:bg-black dark:bg-[#0071e3] dark:hover:bg-[#0077ed]';

  return (
    <div
      onClick={() => !loading && onCancel?.()}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        className="animate-apple-enter w-full max-w-md overflow-hidden rounded-3xl border border-black/[0.1] bg-white p-6 shadow-2xl dark:border-white/[0.15] dark:bg-[#1d1d1f]"
      >
        <div className="flex items-start gap-3.5">
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${
              tone === 'danger'
                ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
                : 'bg-[#0071e3]/10 text-[#0071e3] dark:text-[#2997ff]'
            }`}
          >
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-base font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">{title}</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#0000008f] dark:text-[#f5f5f7]/70">
              {message}
            </p>
          </div>
        </div>

        <div className="mt-6 flex items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={loading}
            onClick={onCancel}
            className="rounded-full border border-black/[0.1] bg-white px-4 py-2 text-xs font-medium text-[#1d1d1f] transition hover:bg-black/[0.04] disabled:opacity-50 dark:border-white/[0.15] dark:bg-transparent dark:text-[#f5f5f7] dark:hover:bg-white/[0.08]"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={onConfirm}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold shadow-sm transition disabled:opacity-60 ${confirmClasses}`}
          >
            {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

