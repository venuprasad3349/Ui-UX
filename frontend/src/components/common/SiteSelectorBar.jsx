import React from 'react';
import { NavLink } from 'react-router-dom';

const AUDIT_SUB_LINKS = [
  { key: 'compare', label: 'Comparison' },
  { key: 'visual', label: 'AI Visual & Redesign' },
  { key: 'journeys', label: 'UX Journeys' },
  { key: 'responsive', label: 'Responsive (5)' },
  { key: 'design-dna', label: 'Design DNA' },
  { key: 'bugs', label: 'AI Bug Reports' },
  { key: 'accessibility', label: 'Accessibility' },
  { key: 'performance', label: 'Performance' },
  { key: 'recommendations', label: 'Recommendations' },
  { key: 'analysis', label: 'Telemetry' },
  { key: 'report', label: 'Final Report' },
];

export function SiteSelectorBar({ auditId, sites = [], selectedSlot, onSelectSlot, rightControls = null }) {
  return (
    <div className="mb-6 space-y-3">
      {auditId && (
        <div className="flex gap-1 overflow-x-auto rounded-2xl border border-black/[0.08] bg-white p-1.5 shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f]">
          {AUDIT_SUB_LINKS.map((item) => (
            <NavLink
              key={item.key}
              to={`/audits/${auditId}/${item.key}`}
              className={({ isActive }) =>
                `shrink-0 rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                  isActive
                    ? 'bg-[#1d1d1f] text-white dark:bg-[#0071e3]'
                    : 'text-[#0000008f] hover:bg-black/[0.04] hover:text-[#1d1d1f] dark:text-[#f5f5f7]/70 dark:hover:bg-white/[0.08] dark:hover:text-[#f5f5f7]'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </div>
      )}

      {sites.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {sites.map((site) => (
              <button
                key={site.slot}
                type="button"
                onClick={() => onSelectSlot(site.slot)}
                className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold transition ${
                  selectedSlot === site.slot
                    ? 'border-[#1d1d1f] bg-[#1d1d1f] text-white dark:border-[#0071e3] dark:bg-[#0071e3]'
                    : 'border-black/[0.1] bg-white text-[#1d1d1f] hover:bg-black/[0.04] dark:border-white/[0.12] dark:bg-[#1d1d1f] dark:text-[#f5f5f7] dark:hover:bg-white/[0.08]'
                }`}
              >
                <span>Website {site.slot}</span>
                <span className="font-normal opacity-80">({site.developerLabel})</span>
                {typeof site.scores?.overall === 'number' && (
                  <span className="rounded-full bg-white/20 px-1.5 py-0.5 font-mono text-[11px]">
                    {site.scores.overall}
                  </span>
                )}
              </button>
            ))}
          </div>
          {rightControls}
        </div>
      )}
    </div>
  );
}

