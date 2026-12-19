import React, { useEffect, useState } from 'react';
import { NavLink, useLocation, useParams } from 'react-router-dom';
import {
  LayoutDashboard,
  PlusCircle,
  Camera,
  Microscope,
  Columns3,
  FileText,
  Sun,
  Moon,
  ChevronDown,
  SlidersHorizontal,
  Settings,
  Trophy,
  History,
  ScanEye,
  MousePointerClick,
  MonitorSmartphone,
  Palette,
  Bug,
  ShieldCheck,
  Gauge,
  Sparkles,
} from 'lucide-react';
import { useTheme } from '../../hooks/useTheme';
import { useEvaluationSettings } from '../../context/EvaluationSettingsContext';
import { auditsApi } from '../../api/auditsApi';

export function AppShell({ children }) {
  const { theme, toggleTheme } = useTheme();
  const { activeParameters, enabledCount } = useEvaluationSettings();
  const params = useParams();
  const location = useLocation();
  const [latestAuditId, setLatestAuditId] = useState(null);
  const [navigating, setNavigating] = useState(false);
  const [weightsOpen, setWeightsOpen] = useState(false);

  useEffect(() => {
    setNavigating(true);
    const timer = setTimeout(() => setNavigating(false), 380);
    return () => clearTimeout(timer);
  }, [location.pathname]);

  useEffect(() => {
    if (params.id) {
      setLatestAuditId(params.id);
      return;
    }
    let mounted = true;
    auditsApi
      .listAudits()
      .then((res) => {
        if (!mounted) return;
        const firstId = res?.audits?.[0]?.id || null;
        setLatestAuditId(firstId);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [params.id]);

  const resolvedId = params.id || latestAuditId;

  const auditLink = (sub) => (resolvedId ? `/audits/${resolvedId}/${sub}` : `/${sub}`);

  const navItems = [
    { to: '/', label: 'Overview Dashboard', icon: LayoutDashboard, exact: true },
    { to: '/new', label: 'New Comparison', icon: PlusCircle },
    { to: '/leaderboard', label: 'Developer Leaderboard', icon: Trophy },
    { to: '/history', label: 'Audit History', icon: History },
    // Temporarily hidden from sidebar navigation
    // {
    //   to: resolvedId ? `/audits/${resolvedId}/screenshots` : '/screenshots',
    //   label: 'Screenshots',
    //   icon: Camera,
    // },
    { to: auditLink('compare'), label: 'Website Comparison', icon: Columns3 },
    { to: auditLink('visual'), label: 'AI Visual & Redesign', icon: ScanEye },
    { to: auditLink('journeys'), label: 'UX Journey Testing', icon: MousePointerClick },
    { to: auditLink('responsive'), label: 'Responsive (5 Views)', icon: MonitorSmartphone },
    { to: auditLink('design-dna'), label: 'Design DNA', icon: Palette },
    { to: auditLink('bugs'), label: 'AI Bug Reports', icon: Bug },
    { to: auditLink('accessibility'), label: 'Accessibility Report', icon: ShieldCheck },
    { to: auditLink('performance'), label: 'Performance Report', icon: Gauge },
    { to: auditLink('recommendations'), label: 'AI Recommendations', icon: Sparkles },
    { to: auditLink('analysis'), label: 'UI/UX Telemetry', icon: Microscope },
    { to: auditLink('report'), label: 'Final Report', icon: FileText },
    { to: '/settings', label: 'Settings', icon: Settings },
  ];

  return (
    <div className="min-h-screen bg-[rgb(245,245,247)] text-[#1d1d1f] transition-colors duration-200 dark:bg-black dark:text-[#f5f5f7]">
      {navigating && (
        <div className="no-print fixed inset-x-0 top-0 z-50 h-0.5 overflow-hidden bg-black/[0.05] dark:bg-white/[0.08]">
          <div className="animate-apple-bar h-full w-1/2 bg-[#0071e3] dark:bg-[#2997ff]" />
        </div>
      )}

      <div className="flex min-h-screen flex-col lg:flex-row">
        {/* Sticky Apple-style frosted sidebar */}
        <aside className="no-print sticky top-0 z-30 w-full shrink-0 border-b border-black/[0.08] bg-white/90 backdrop-blur-xl dark:border-white/[0.12] dark:bg-[#1d1d1f]/95 lg:flex lg:h-screen lg:w-64 lg:flex-col lg:border-b-0 lg:border-r">
          <div className="flex h-16 shrink-0 items-center justify-between border-b border-black/[0.08] px-5 dark:border-white/[0.1]">
            <NavLink to="/" className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-xl border border-black/[0.08] bg-white p-1 shadow-sm dark:border-white/[0.12] dark:bg-[#2c2c2e]">
                <img src="/logo.png" alt="Panna Design AI logo" className="h-full w-full object-contain" />
              </div>
              <div>
                <div className="text-sm font-semibold tracking-tight">Panna Design AI</div>
                <div className="text-[11px] text-[#0000008f] dark:text-[#f5f5f7]/60">UI/UX Benchmark</div>
              </div>
            </NavLink>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleTheme}
                aria-label="Toggle theme"
                title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                className="rounded-full border border-black/[0.1] bg-[rgb(245,245,247)] p-2 text-[#1d1d1f] transition hover:bg-black/[0.06] dark:border-white/[0.15] dark:bg-[#2c2c2e] dark:text-[#f5f5f7] dark:hover:bg-white/[0.12]"
              >
                {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <nav className="flex gap-1 overflow-x-auto p-3 lg:flex-1 lg:flex-col lg:overflow-y-auto">
            {navItems.map((item) => {
              const Icon = item.icon;
              if (item.disabled) {
                return (
                  <span
                    key={item.label}
                    aria-disabled="true"
                    title={`${item.label} (disabled)`}
                    className="flex shrink-0 cursor-not-allowed items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-medium text-[#0000008f]/50 opacity-50 dark:text-[#f5f5f7]/40"
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                );
              }
              return (
                <NavLink
                  key={item.label}
                  to={item.to}
                  end={item.exact}
                  className={({ isActive }) =>
                    `flex shrink-0 items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                      isActive
                        ? 'bg-[#1d1d1f] text-white shadow-sm dark:bg-[#0071e3] dark:text-white'
                        : 'text-[#0000008f] hover:bg-black/[0.04] hover:text-[#1d1d1f] dark:text-[#f5f5f7]/70 dark:hover:bg-white/[0.08] dark:hover:text-[#f5f5f7]'
                    }`
                  }
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </nav>

          {/* Bottom Sidebar: Collapsible Active Weights + Settings Link */}
          <div className="hidden shrink-0 border-t border-black/[0.08] p-3 dark:border-white/[0.1] lg:block">
            <button
              type="button"
              onClick={() => setWeightsOpen((prev) => !prev)}
              aria-expanded={weightsOpen}
              className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-medium text-[#1d1d1f] transition hover:bg-black/[0.04] dark:text-[#f5f5f7] dark:hover:bg-white/[0.08]"
            >
              <span className="flex items-center gap-2">
                <SlidersHorizontal className="h-3.5 w-3.5 text-[#0000008f] dark:text-[#f5f5f7]/60" />
                <span>Evaluation Weights</span>
              </span>
              <span className="flex items-center gap-1.5">
                <span className="rounded-full bg-[rgb(245,245,247)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#0000008f] dark:bg-white/[0.1] dark:text-[#f5f5f7]/75">
                  {enabledCount}/8
                </span>
                <ChevronDown
                  className={`h-3.5 w-3.5 text-[#0000008f] transition-transform duration-200 dark:text-[#f5f5f7]/60 ${
                    weightsOpen ? 'rotate-180' : ''
                  }`}
                />
              </span>
            </button>

            <div
              className={`grid transition-all duration-200 ease-out ${
                weightsOpen ? 'mt-2 grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
              }`}
            >
              <div className="overflow-hidden">
                <ul className="space-y-1.5 rounded-xl bg-[rgb(245,245,247)] p-3 text-[11px] text-[#0000008f] dark:bg-black/45 dark:text-[#f5f5f7]/70">
                  {activeParameters.map((item, idx) => (
                    <li key={item.key} className="flex items-center justify-between gap-2">
                      <span className="truncate">
                        {idx + 1}. {item.shortLabel}
                      </span>
                      <span className="shrink-0 font-mono font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                        {item.percent}%
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </aside>

        {/* Main Content */}
        <main className="flex-1 overflow-x-hidden">
          <div className="mx-auto max-w-7xl px-4 py-7 sm:px-6 lg:px-8">{children}</div>
        </main>
      </div>
    </div>
  );
}
