import React, { useState } from 'react';
import { useParams } from 'react-router-dom';
import { Monitor, Laptop, Tablet, Smartphone } from 'lucide-react';
import { useAuditDetail } from '../hooks/useAuditDetail';
import { PageHeader } from '../components/layout/PageHeader';
import { SiteSelectorBar } from '../components/common/SiteSelectorBar';
import { EmptyAuditState } from '../components/common/EmptyAuditState';
import { LoadingView } from '../components/common/LoadingView';
import { ScoreBadge } from '../components/common/ScoreBadge';

const VIEWPORT_DEFS = [
  { key: 'desktop', title: 'Desktop', size: '1440×900', icon: Monitor, shotKey: 'desktopUrl' },
  { key: 'laptop', title: 'Laptop', size: '1024×768', icon: Laptop, shotKey: 'laptopUrl' },
  { key: 'tablet', title: 'Tablet', size: '768×1024', icon: Tablet, shotKey: 'tabletUrl' },
  { key: 'mobile', title: 'Mobile', size: '390×844', icon: Smartphone, shotKey: 'mobileUrl' },
  { key: 'smallMobile', title: 'Small Mobile', size: '360×800', icon: Smartphone, shotKey: 'smallMobileUrl' },
];

export function ResponsiveAnalysisPage() {
  const { id } = useParams();
  const { audit, loading, error } = useAuditDetail(id);
  const [selectedSlot, setSelectedSlot] = useState('A');

  const sites = audit?.sites || [];
  const activeSite = sites.find((s) => s.slot === selectedSlot) || sites[0];
  const viewports = activeSite?.objectiveMetrics?.viewports || {};

  return (
    <div>
      <PageHeader
        title="5-Viewport Responsive Analysis"
        subtitle="Independent viewport inspection across Desktop (1440×900), Laptop (1024×768), Tablet (768×1024), Mobile (390×844), and Small Mobile (360×800)."
      />

      {error && (
        <div className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
          {error}
        </div>
      )}

      {loading ? (
        <LoadingView variant="cards" title="Loading Multi-Viewport Matrix..." />
      ) : !activeSite ? (
        <EmptyAuditState title="No Responsive Data Yet" />
      ) : (
        <>
          <SiteSelectorBar
            auditId={audit?.id}
            sites={sites}
            selectedSlot={activeSite.slot}
            onSelectSlot={setSelectedSlot}
            rightControls={
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-full bg-white px-3 py-1.5 shadow-sm dark:bg-[#1d1d1f]">
                  Desktop: <strong>{activeSite.scores?.desktop?.score ?? 'Not Tested'}</strong>
                </span>
                <span className="rounded-full bg-white px-3 py-1.5 shadow-sm dark:bg-[#1d1d1f]">
                  Tablet: <strong>{activeSite.scores?.tablet?.score ?? 'Not Tested'}</strong>
                </span>
                <span className="rounded-full bg-white px-3 py-1.5 shadow-sm dark:bg-[#1d1d1f]">
                  Mobile: <strong>{activeSite.scores?.mobile?.score ?? 'Not Tested'}</strong>
                </span>
              </div>
            }
          />

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
            {VIEWPORT_DEFS.map((def) => {
              const Icon = def.icon;
              const vp = viewports[def.key] || {};
              const imgUrl = vp.screenshotUrl || activeSite.screenshots?.[def.shotKey];
              const tested = vp.tested !== false && (typeof vp.overflowPx === 'number' || typeof vp.score === 'number');
              return (
                <div
                  key={def.key}
                  className="flex flex-col overflow-hidden rounded-2xl border border-black/[0.08] bg-white shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f]"
                >
                  <div className="flex items-center justify-between border-b border-black/[0.06] px-4 py-3 dark:border-white/[0.08]">
                    <div className="flex items-center gap-2">
                      <Icon className="h-4 w-4 text-[#0071e3] dark:text-[#2997ff]" />
                      <div>
                        <div className="text-sm font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                          {def.title}
                        </div>
                        <div className="font-mono text-[11px] text-[#0000008f] dark:text-[#f5f5f7]/60">
                          {def.size}
                        </div>
                      </div>
                    </div>
                    <ScoreBadge score={tested ? vp.score ?? null : null} size="sm" />
                  </div>

                  <div className="bg-[rgb(245,245,247)] p-3 dark:bg-black/60">
                    {imgUrl ? (
                      <img
                        src={imgUrl}
                        alt={`${activeSite.developerLabel} ${def.title}`}
                        className="mx-auto h-48 w-full rounded-xl border border-black/[0.08] object-cover object-top dark:border-white/[0.1]"
                      />
                    ) : (
                      <div className="flex h-48 items-center justify-center rounded-xl border border-dashed border-black/[0.15] text-xs text-[#0000008f] dark:border-white/[0.15] dark:text-[#f5f5f7]/60">
                        Not Tested
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2 p-4 text-xs">
                    <div className="rounded-xl bg-[rgb(245,245,247)] p-2.5 dark:bg-black/45">
                      <div className="text-[10px] text-[#0000008f] dark:text-[#f5f5f7]/60">Overflow</div>
                      <div className="font-mono font-semibold">{tested ? `${vp.overflowPx ?? 0} px` : 'Not Tested'}</div>
                    </div>
                    <div className="rounded-xl bg-[rgb(245,245,247)] p-2.5 dark:bg-black/45">
                      <div className="text-[10px] text-[#0000008f] dark:text-[#f5f5f7]/60">Overlaps</div>
                      <div className="font-mono font-semibold">{tested ? vp.overlappingComponents ?? 0 : 'Not Tested'}</div>
                    </div>
                    <div className="rounded-xl bg-[rgb(245,245,247)] p-2.5 dark:bg-black/45">
                      <div className="text-[10px] text-[#0000008f] dark:text-[#f5f5f7]/60">Small Targets</div>
                      <div className="font-mono font-semibold">{tested ? vp.smallTouchTargets ?? 0 : 'Not Tested'}</div>
                    </div>
                    <div className="rounded-xl bg-[rgb(245,245,247)] p-2.5 dark:bg-black/45">
                      <div className="text-[10px] text-[#0000008f] dark:text-[#f5f5f7]/60">Unreadable (&lt;12px)</div>
                      <div className="font-mono font-semibold">{tested ? vp.smallFontCount ?? 0 : 'Not Tested'}</div>
                    </div>
                    <div className="col-span-2 flex items-center justify-between rounded-xl bg-[rgb(245,245,247)] px-3 py-2 dark:bg-black/45">
                      <span className="text-[11px] text-[#0000008f] dark:text-[#f5f5f7]/60">Navigation State</span>
                      <span className={`font-semibold ${vp.brokenNav ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                        {!tested ? 'Not Tested' : vp.brokenNav ? 'Broken / Wrapped' : 'Intact'}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

