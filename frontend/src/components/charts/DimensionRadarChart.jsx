import React from 'react';
import {
  ResponsiveContainer,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
  Legend,
  Tooltip,
} from 'recharts';
import { CATEGORY_WEIGHTS, DESKTOP_WEIGHTS, MOBILE_WEIGHTS } from '../../utils/scoring';

const SLOT_COLORS = {
  A: '#10b981',
  B: '#3b82f6',
  C: '#f59e0b',
  D: '#ef4444',
  E: '#8b5cf6',
};

export function DimensionRadarChart({ sites = [], mode = 'overall' }) {
  const weights =
    mode === 'desktop' ? DESKTOP_WEIGHTS : mode === 'mobile' ? MOBILE_WEIGHTS : CATEGORY_WEIGHTS;

  const data = weights.map((cat) => {
    const row = { dimension: cat.shortLabel || cat.label };
    for (const site of sites) {
      const value =
        mode === 'desktop'
          ? site?.scores?.desktop?.[cat.key]
          : mode === 'mobile'
          ? site?.scores?.mobile?.[cat.key]
          : site?.scores?.[cat.key];
      row[`Site ${site.slot}`] = typeof value === 'number' ? value : 0;
    }
    return row;
  });

  return (
    <div className="rounded-2xl border border-black/[0.08] bg-white p-5 shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f]">
      <div className="mb-4">
        <h3 className="text-sm font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
          {mode === 'desktop'
            ? 'Desktop UI/UX Footprint'
            : mode === 'mobile'
            ? 'Mobile UI/UX Footprint'
            : '8-Parameter UI/UX Footprint Radar'}
        </h3>
        <p className="text-xs text-[#0000008f] dark:text-[#f5f5f7]/60">
          Balanced profile across visual design, UX, layout, responsiveness, functionality &amp; vitals
        </p>
      </div>
      <div className="h-72 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <RadarChart data={data}>
            <PolarGrid stroke="#cbd5e1" opacity={0.6} />
            <PolarAngleAxis dataKey="dimension" tick={{ fontSize: 11 }} />
            <PolarRadiusAxis angle={30} domain={[0, 100]} tick={{ fontSize: 10 }} />
            <Tooltip />
            <Legend wrapperStyle={{ fontSize: '12px' }} />
            {sites.map((site) => (
              <Radar
                key={site.slot}
                name={`Site ${site.slot}`}
                dataKey={`Site ${site.slot}`}
                stroke={SLOT_COLORS[site.slot] || '#6366f1'}
                fill={SLOT_COLORS[site.slot] || '#6366f1'}
                fillOpacity={0.14}
              />
            ))}
          </RadarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
