import React from 'react';

export function PageHeader({ title, subtitle, actions }) {
  return (
    <div className="mb-6 flex flex-col gap-4 border-b border-black/[0.08] pb-5 dark:border-white/[0.12] sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[#1d1d1f] dark:text-[#f5f5f7]">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-[#0000008f] dark:text-[#f5f5f7]/65">{subtitle}</p>}
      </div>
      {actions && <div className="no-print flex flex-wrap items-center gap-2.5">{actions}</div>}
    </div>
  );
}
