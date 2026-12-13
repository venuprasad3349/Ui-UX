import React from 'react';
import { X } from 'lucide-react';

export function ScreenshotViewportModal({ open, onClose, site, mode, imageUrl }) {
  if (!open || !site) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md">
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-black/[0.1] bg-white shadow-2xl dark:border-white/[0.15] dark:bg-[#1d1d1f]">
        <div className="flex items-center justify-between border-b border-black/[0.08] px-5 py-3.5 dark:border-white/[0.1]">
          <div>
            <h3 className="text-sm font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
              Website {site.slot} — {site.developerLabel}
            </h3>
            <p className="text-xs text-[#0000008f] dark:text-[#f5f5f7]/60">
              {mode === 'mobile'
                ? 'Mobile Viewport (390×844)'
                : mode === 'full'
                ? 'Full-Page Capture (1440px width)'
                : 'Desktop Viewport (1440×900)'}{' '}
              • {site.url}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-[#0000008f] hover:bg-black/[0.06] dark:text-[#f5f5f7]/70 dark:hover:bg-white/[0.1]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-auto bg-[rgb(245,245,247)] p-6 dark:bg-black">
          {imageUrl ? (
            <img
              src={imageUrl}
              alt={`${site.developerLabel} ${mode} screenshot`}
              className={`mx-auto rounded-xl border border-black/[0.08] shadow-lg dark:border-white/[0.12] ${
                mode === 'mobile' ? 'max-w-[390px]' : 'w-full max-w-4xl'
              }`}
            />
          ) : (
            <div className="py-20 text-center text-sm text-[#0000008f] dark:text-[#f5f5f7]/60">No screenshot available.</div>
          )}
        </div>
      </div>
    </div>
  );
}

