import React from 'react';
import { Link } from 'react-router-dom';
import { PlusCircle, Sparkles } from 'lucide-react';

export function EmptyAuditState({ title = 'No Website Audits Yet', message }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-black/[0.08] bg-white px-6 py-16 text-center shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f]">
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[rgb(245,245,247)] text-[#1d1d1f] dark:bg-white/[0.08] dark:text-[#f5f5f7]">
        <Sparkles className="h-5 w-5" />
      </div>
      <h3 className="mt-4 text-base font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">{title}</h3>
      <p className="mt-1.5 max-w-md text-xs text-[#0000008f] dark:text-[#f5f5f7]/65">
        {message ||
          'Submit 1 website or compare up to 5 developer URLs to capture Playwright screenshots and run Lighthouse, axe-core, and Vision AI analysis.'}
      </p>
      <Link
        to="/new"
        className="mt-5 inline-flex items-center gap-2 rounded-full bg-[#1d1d1f] px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-black dark:bg-[#0071e3] dark:hover:bg-[#0077ed]"
      >
        <PlusCircle className="h-4 w-4" />
        Start New Evaluation
      </Link>
    </div>
  );
}

