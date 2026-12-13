import React from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { CATEGORY_WEIGHTS, DESKTOP_WEIGHTS, MOBILE_WEIGHTS } from '../../utils/scoring';

const SLOT_COLORS = {
  A: '#10b981',
  B: '#3b82f6',
  C: '#f59e0b',
  D: '#ef4444',
  E: '#8b5cf6',
};

export function CategoryBarChart({ sites = [], mode = 'overall' }) {
  const weights =
    mode === 'desktop' ? DESKTOP_WEIGHTS : mode === 'mobile' ? MOBILE_WEIGHTS : CATEGORY_WEIGHTS;

  const data = weights.map((cat) => {
    const row = { category: cat.shortLabel || cat.label };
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

  const subtitle =
    mode === 'desktop'
      ? 'Independent 1440×900 desktop category scores (0–100)'
      : mode === 'mobile'
      ? 'Independent 390×844 mobile category scores (0–100)'
      : 'Combined weighted category scores (0–100)';

  return (
    <div className="rounded-2xl border border-black/[0.08] bg-white p-5 shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f]">
      <div className="mb-4">
        <h3 className="text-sm font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
          {mode === 'desktop'
            ? 'Desktop Score Comparison'
            : mode === 'mobile'
            ? 'Mobile Score Comparison'
            : 'Category Score Comparison'}
        </h3>
        <p className="text-xs text-[#0000008f] dark:text-[#f5f5f7]/60">{subtitle}</p>
      </div>
      <div className="h-72 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 12, left: -12, bottom: 8 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.5} />
            <XAxis dataKey="category" tick={{ fontSize: 11 }} />
            <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
            <Tooltip
              contentStyle={{
                borderRadius: '0.5rem',
                border: '1px solid #e2e8f0',
                fontSize: '12px',
              }}
            />
            <Legend wrapperStyle={{ fontSize: '12px' }} />
            {sites.map((site) => (
              <Bar
                key={site.slot}
                dataKey={`Site ${site.slot}`}
                fill={SLOT_COLORS[site.slot] || '#6366f1'}
                radius={[4, 4, 0, 0]}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
