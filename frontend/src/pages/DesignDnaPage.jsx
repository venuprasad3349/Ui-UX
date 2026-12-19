import React, { useState } from 'react';
import { useParams } from 'react-router-dom';
import { Palette, Type, Layers, Box, Compass, CheckCircle2, AlertTriangle } from 'lucide-react';
import { useAuditDetail } from '../hooks/useAuditDetail';
import { PageHeader } from '../components/layout/PageHeader';
import { SiteSelectorBar } from '../components/common/SiteSelectorBar';
import { EmptyAuditState } from '../components/common/EmptyAuditState';
import { LoadingView } from '../components/common/LoadingView';
import { ScoreBadge } from '../components/common/ScoreBadge';

function SwatchRow({ label, items = [] }) {
  return (
    <div>
      <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#0000008f] dark:text-[#f5f5f7]/60">
        {label}
      </div>
      {items.length === 0 ? (
        <span className="text-xs text-[#0000008f] dark:text-[#f5f5f7]/55">None extracted</span>
      ) : (
        <div className="flex flex-wrap gap-2">
          {items.map((c) => (
            <div
              key={c.value}
              className="flex items-center gap-2 rounded-xl border border-black/[0.08] bg-[rgb(245,245,247)] px-2.5 py-1.5 text-xs dark:border-white/[0.1] dark:bg-black/45"
            >
              <span
                className="h-4 w-4 rounded-md border border-black/15"
                style={{ backgroundColor: c.value }}
              />
              <span className="font-mono font-medium">{c.value}</span>
              <span className="text-[10px] text-[#0000008f] dark:text-[#f5f5f7]/55">×{c.count}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function DesignDnaPage() {
  const { id } = useParams();
  const { audit, loading, error } = useAuditDetail(id);
  const [selectedSlot, setSelectedSlot] = useState('A');

  const sites = audit?.sites || [];
  const activeSite = sites.find((s) => s.slot === selectedSlot) || sites[0];
  const dna = activeSite?.objectiveMetrics?.designDna || {};

  return (
    <div>
      <PageHeader
        title="AI Design DNA"
        subtitle="Extracted color system, typography hierarchy, spacing tokens, radii, button/card/nav signatures, and token consistency score."
      />

      {error && (
        <div className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
          {error}
        </div>
      )}

      {loading ? (
        <LoadingView variant="analysis" title="Extracting Design DNA Tokens..." />
      ) : !activeSite ? (
        <EmptyAuditState title="No Design DNA Data Yet" />
      ) : (
        <>
          <SiteSelectorBar
            auditId={audit?.id}
            sites={sites}
            selectedSlot={activeSite.slot}
            onSelectSlot={setSelectedSlot}
          />

          {!dna.tested ? (
            <div className="rounded-2xl border border-black/[0.08] bg-white p-8 text-center text-xs text-[#0000008f] shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f] dark:text-[#f5f5f7]/65">
              Design DNA: <strong>Not Tested</strong> for this site. Re-run analysis to extract live computed styles and token consistency.
            </div>
          ) : (
            <div className="space-y-6">
              {/* Consistency Report Banner */}
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-black/[0.08] bg-white p-5 shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f]">
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wide text-[#0071e3] dark:text-[#2997ff]">
                    Design Consistency Report
                  </div>
                  <p className="mt-1 text-sm text-[#1d1d1f] dark:text-[#f5f5f7]">{dna.summary}</p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-xs text-[#0000008f] dark:text-[#f5f5f7]/60">Consistency Score</span>
                  <ScoreBadge score={dna.consistencyScore ?? null} size="lg" />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                {/* Color System */}
                <div className="space-y-4 rounded-2xl border border-black/[0.08] bg-white p-5 shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f]">
                  <div className="flex items-center gap-2 border-b border-black/[0.06] pb-3 dark:border-white/[0.08]">
                    <Palette className="h-4 w-4 text-[#0071e3]" />
                    <h2 className="text-sm font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">Color System</h2>
                  </div>
                  <SwatchRow label="Primary & Accent Colors" items={dna.palette?.primary} />
                  <SwatchRow label="Surface & Backgrounds" items={dna.palette?.backgrounds} />
                  <SwatchRow label="Typography Colors" items={dna.palette?.text} />
                </div>

                {/* Typography */}
                <div className="space-y-4 rounded-2xl border border-black/[0.08] bg-white p-5 shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f]">
                  <div className="flex items-center gap-2 border-b border-black/[0.06] pb-3 dark:border-white/[0.08]">
                    <Type className="h-4 w-4 text-[#0071e3]" />
                    <h2 className="text-sm font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">Typography Scale</h2>
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                    <div className="rounded-xl bg-[rgb(245,245,247)] p-3 dark:bg-black/45">
                      <div className="text-[10px] text-[#0000008f] dark:text-[#f5f5f7]/60">H1 Size</div>
                      <div className="font-mono text-sm font-semibold">{dna.typography?.h1SizePx ?? '—'}px</div>
                    </div>
                    <div className="rounded-xl bg-[rgb(245,245,247)] p-3 dark:bg-black/45">
                      <div className="text-[10px] text-[#0000008f] dark:text-[#f5f5f7]/60">Body Size</div>
                      <div className="font-mono text-sm font-semibold">{dna.typography?.bodySizePx ?? '—'}px</div>
                    </div>
                    <div className="rounded-xl bg-[rgb(245,245,247)] p-3 dark:bg-black/45">
                      <div className="text-[10px] text-[#0000008f] dark:text-[#f5f5f7]/60">H1/Body Ratio</div>
                      <div className="font-mono text-sm font-semibold">{dna.typography?.h1ToBodyRatio ?? '—'}x</div>
                    </div>
                    <div className="rounded-xl bg-[rgb(245,245,247)] p-3 dark:bg-black/45">
                      <div className="text-[10px] text-[#0000008f] dark:text-[#f5f5f7]/60">Avg Line-Height</div>
                      <div className="font-mono text-sm font-semibold">{dna.typography?.avgLineHeight ?? '—'}</div>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-xs">
                    {(dna.typography?.fontFamilies || []).map((f) => (
                      <span key={f.value} className="rounded-full bg-[rgb(245,245,247)] px-3 py-1 font-mono dark:bg-black/45">
                        {f.value} (×{f.count})
                      </span>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-[11px]">
                    {(dna.typography?.fontWeights || []).map((w) => (
                      <span key={w.value} className="rounded-lg bg-black/[0.05] px-2 py-0.5 font-mono dark:bg-white/[0.08]">
                        w{w.value}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Spacing & Radii */}
                <div className="space-y-4 rounded-2xl border border-black/[0.08] bg-white p-5 shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f]">
                  <div className="flex items-center justify-between border-b border-black/[0.06] pb-3 dark:border-white/[0.08]">
                    <span className="flex items-center gap-2 text-sm font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                      <Layers className="h-4 w-4 text-[#0071e3]" /> Spacing &amp; Border Radius
                    </span>
                    <span className="font-mono text-xs text-emerald-600 dark:text-emerald-400">
                      {dna.spacing?.gridAdherencePct ?? 0}% on 4px grid
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-xs">
                    {(dna.spacing?.tokens || []).map((t) => (
                      <span key={t.value} className="rounded-lg bg-[rgb(245,245,247)] px-2.5 py-1 font-mono dark:bg-black/45">
                        {t.value} (×{t.count})
                      </span>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-xs">
                    {(dna.borderRadius?.tokens || []).map((r) => (
                      <span key={r.value} className="rounded-lg border border-black/[0.08] px-2.5 py-1 font-mono dark:border-white/[0.12]">
                        radius: {r.value}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Component & Navigation Patterns */}
                <div className="space-y-3 rounded-2xl border border-black/[0.08] bg-white p-5 shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f]">
                  <div className="flex items-center gap-2 border-b border-black/[0.06] pb-3 dark:border-white/[0.08]">
                    <Box className="h-4 w-4 text-[#0071e3]" />
                    <h2 className="text-sm font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                      Button, Card &amp; Navigation Signatures
                    </h2>
                  </div>
                  <div className="grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-3">
                    <div className="rounded-xl bg-[rgb(245,245,247)] p-3 dark:bg-black/45">
                      <div className="font-semibold">Buttons ({dna.components?.buttons?.count ?? 0})</div>
                      <div className="mt-1 text-[#0000008f] dark:text-[#f5f5f7]/65">
                        Variants: {dna.components?.buttons?.variantCount ?? 0} • Avg H: {dna.components?.buttons?.avgHeightPx ?? '—'}px
                      </div>
                    </div>
                    <div className="rounded-xl bg-[rgb(245,245,247)] p-3 dark:bg-black/45">
                      <div className="font-semibold">Cards ({dna.components?.cards?.count ?? 0})</div>
                      <div className="mt-1 text-[#0000008f] dark:text-[#f5f5f7]/65">
                        Radii: {(dna.components?.cards?.radii || []).join(', ') || 'none'}
                      </div>
                    </div>
                    <div className="rounded-xl bg-[rgb(245,245,247)] p-3 dark:bg-black/45">
                      <div className="flex items-center gap-1 font-semibold">
                        <Compass className="h-3.5 w-3.5" /> Navigation
                      </div>
                      <div className="mt-1 text-[#0000008f] dark:text-[#f5f5f7]/65">
                        {dna.components?.navigation?.isStickyOrFixed ? 'Sticky/Fixed' : 'Static'} • {dna.components?.navigation?.heightPx ?? '—'}px • {dna.components?.navigation?.itemCount ?? 0} items
                      </div>
                    </div>
                  </div>
                  {(dna.inconsistencies || []).length > 0 ? (
                    <ul className="space-y-1 text-xs">
                      {dna.inconsistencies.map((inc, idx) => (
                        <li key={idx} className="flex items-center gap-1.5 text-amber-700 dark:text-amber-300">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                          {inc}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div className="flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="h-3.5 w-3.5" /> No structural Design DNA inconsistencies detected.
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

