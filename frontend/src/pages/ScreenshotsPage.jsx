import React, { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Monitor, Smartphone, Maximize2, Camera, RefreshCw } from 'lucide-react';
import { useAuditDetail } from '../hooks/useAuditDetail';
import { PageHeader } from '../components/layout/PageHeader';
import { EmptyAuditState } from '../components/common/EmptyAuditState';
import { LoadingBanner, LoadingView } from '../components/common/LoadingView';
import { StatusBadge } from '../components/common/StatusBadge';
import { ScreenshotViewportModal } from '../components/screenshots/ScreenshotViewportModal';

export function ScreenshotsPage() {
  const { id } = useParams();
  const { audit, loading, actionLoading, error, triggerCapture } = useAuditDetail(id);
  const [viewMode, setViewMode] = useState('desktop');
  const [modalState, setModalState] = useState({ open: false, site: null, imageUrl: null });

  const sites = audit?.sites || [];

  const getUrlForMode = (site) => {
    if (viewMode === 'mobile') return site?.screenshots?.mobileUrl;
    if (viewMode === 'full') return site?.screenshots?.fullPageUrl;
    return site?.screenshots?.desktopUrl;
  };

  return (
    <div>
      <PageHeader
        title="Website Screenshot Capture"
        subtitle={
          audit
            ? `${audit.title} — Standardized Playwright captures (1440px Desktop, 390px Mobile, Full-Page)`
            : 'Loading audit screenshots...'
        }
        actions={
          <>
            <div className="inline-flex rounded-full border border-black/[0.1] bg-white p-1 dark:border-white/[0.14] dark:bg-[#1d1d1f]">
              {[
                { id: 'desktop', label: 'Desktop (1440px)', icon: Monitor },
                { id: 'mobile', label: 'Mobile (390px)', icon: Smartphone },
                { id: 'full', label: 'Full Page', icon: Maximize2 },
              ].map((tab) => {
                const Icon = tab.icon;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setViewMode(tab.id)}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition ${
                      viewMode === tab.id
                        ? 'bg-[#1d1d1f] text-white dark:bg-[#0071e3]'
                        : 'text-[#0000008f] hover:text-[#1d1d1f] dark:text-[#f5f5f7]/65 dark:hover:text-[#f5f5f7]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {audit && (
              <button
                type="button"
                onClick={triggerCapture}
                disabled={actionLoading}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#1d1d1f] px-4 py-2 text-xs font-semibold text-white hover:bg-black disabled:opacity-50 dark:bg-[#0071e3] dark:hover:bg-[#0077ed]"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${actionLoading ? 'animate-spin' : ''}`} />
                Re-capture Screenshots
              </button>
            )}
          </>
        }
      />

      {error && (
        <div className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
          {error}
        </div>
      )}

      {actionLoading && (
        <LoadingBanner
          title="Capturing Playwright Screenshots..."
          subtitle="Rendering 1440px Desktop, 390px Mobile, and Full-Page screenshots for each site."
        />
      )}

      {loading ? (
        <LoadingView
          variant="screenshots"
          title="Loading Captured Screenshots..."
          subtitle="Fetching desktop, mobile, and full-page previews from Supabase Storage."
        />
      ) : !audit ? (
        <EmptyAuditState title="No Screenshots Yet" />
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {sites.map((site) => {
            const imageUrl = getUrlForMode(site);
            return (
              <div
                key={site.id || site.slot}
                className="overflow-hidden rounded-2xl border border-black/[0.08] bg-white shadow-card dark:border-white/[0.12] dark:bg-[#1d1d1f]"
              >
                <div className="flex items-center justify-between border-b border-black/[0.06] px-4 py-3 dark:border-white/[0.08]">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-[#1d1d1f] text-[11px] font-bold text-white dark:bg-white/[0.12]">
                        {site.slot}
                      </span>
                      <span className="text-sm font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                        {site.developerLabel}
                      </span>
                    </div>
                    <div className="mt-0.5 truncate font-mono text-[11px] text-[#0000008f] dark:text-[#f5f5f7]/55">{site.url}</div>
                  </div>
                  <StatusBadge status={site.status} />
                </div>

                <div className="bg-[rgb(245,245,247)] p-4 dark:bg-black/60">
                  {imageUrl ? (
                    <button
                      type="button"
                      onClick={() => setModalState({ open: true, site, imageUrl })}
                      className="group relative block w-full overflow-hidden rounded-xl border border-black/[0.08] bg-white dark:border-white/[0.1] dark:bg-[#1d1d1f]"
                    >
                      <img
                        src={imageUrl}
                        alt={`${site.developerLabel} ${viewMode}`}
                        className={`mx-auto object-cover object-top transition duration-200 group-hover:scale-[1.01] ${
                          viewMode === 'mobile' ? 'h-80 max-w-[210px]' : 'h-72 w-full'
                        }`}
                      />
                      <span className="absolute bottom-2 right-2 rounded-full bg-[#1d1d1f]/85 px-2.5 py-1 text-[11px] font-medium text-white opacity-0 transition group-hover:opacity-100">
                        Click to inspect
                      </span>
                    </button>
                  ) : (
                    <div className="flex h-64 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-black/[0.15] text-[#0000008f] dark:border-white/[0.15] dark:text-[#f5f5f7]/55">
                      <Camera className="h-6 w-6" />
                      <span className="text-xs">No {viewMode} screenshot captured yet</span>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {audit && (
        <div className="mt-6 flex justify-end">
          <Link
            to={`/audits/${audit.id}/analysis`}
            className="rounded-full bg-[#1d1d1f] px-5 py-2 text-xs font-semibold text-white hover:bg-black dark:bg-[#0071e3] dark:hover:bg-[#0077ed]"
          >
            Proceed to UI/UX Analysis →
          </Link>
        </div>
      )}

      <ScreenshotViewportModal
        open={modalState.open}
        onClose={() => setModalState({ open: false, site: null, imageUrl: null })}
        site={modalState.site}
        mode={viewMode}
        imageUrl={modalState.imageUrl}
      />
    </div>
  );
}
