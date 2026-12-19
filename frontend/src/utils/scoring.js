export const CATEGORY_WEIGHTS = [
  { key: 'visualDesign', deviceKey: 'visualDesign', label: 'Visual Design & Creativity', shortLabel: 'Visual', weight: 0.2, percent: 20 },
  { key: 'userExperience', deviceKey: 'ux', label: 'User Experience (UX)', shortLabel: 'UX', weight: 0.2, percent: 20 },
  { key: 'layoutConsistency', deviceKey: 'layout', label: 'Layout & Consistency', shortLabel: 'Layout', weight: 0.1, percent: 10 },
  { key: 'responsiveness', deviceKey: 'responsiveness', label: 'Responsive Design', shortLabel: 'Responsive', weight: 0.15, percent: 15 },
  { key: 'navigationFunctionality', deviceKey: 'functionality', label: 'Navigation & Functionality', shortLabel: 'Functionality', weight: 0.1, percent: 10 },
  { key: 'accessibility', deviceKey: 'accessibility', label: 'Accessibility', shortLabel: 'Accessibility', weight: 0.1, percent: 10 },
  { key: 'performance', deviceKey: 'performance', label: 'Performance & Loading Speed', shortLabel: 'Performance', weight: 0.1, percent: 10 },
  { key: 'stability', deviceKey: 'stability', label: 'Technical Stability', shortLabel: 'Stability', weight: 0.05, percent: 5 },
];

export const DESKTOP_WEIGHTS = [
  { key: 'visualDesign', label: 'Visual Design', shortLabel: 'Visual', weight: 0.2, percent: 20 },
  { key: 'ux', label: 'UX', shortLabel: 'UX', weight: 0.15, percent: 15 },
  { key: 'layout', label: 'Layout', shortLabel: 'Layout', weight: 0.15, percent: 15 },
  { key: 'responsiveness', label: 'Responsiveness', shortLabel: 'Responsive', weight: 0.05, percent: 5 },
  { key: 'functionality', label: 'Functionality', shortLabel: 'Functionality', weight: 0.15, percent: 15 },
  { key: 'accessibility', label: 'Accessibility', shortLabel: 'Accessibility', weight: 0.1, percent: 10 },
  { key: 'performance', label: 'Performance', shortLabel: 'Performance', weight: 0.15, percent: 15 },
  { key: 'stability', label: 'Stability', shortLabel: 'Stability', weight: 0.05, percent: 5 },
];

export const MOBILE_WEIGHTS = [
  { key: 'visualDesign', label: 'Visual Design', shortLabel: 'Visual', weight: 0.15, percent: 15 },
  { key: 'ux', label: 'UX', shortLabel: 'UX', weight: 0.2, percent: 20 },
  { key: 'layout', label: 'Layout', shortLabel: 'Layout', weight: 0.1, percent: 10 },
  { key: 'responsiveness', label: 'Responsiveness', shortLabel: 'Responsive', weight: 0.2, percent: 20 },
  { key: 'functionality', label: 'Functionality', shortLabel: 'Functionality', weight: 0.15, percent: 15 },
  { key: 'accessibility', label: 'Accessibility', shortLabel: 'Accessibility', weight: 0.1, percent: 10 },
  { key: 'performance', label: 'Performance', shortLabel: 'Performance', weight: 0.05, percent: 5 },
  { key: 'stability', label: 'Stability', shortLabel: 'Stability', weight: 0.05, percent: 5 },
];

export function computeOverallFromDevices(
  desktopScore,
  mobileScore,
  desktopWeight = 0.4,
  mobileWeight = 0.6,
  tabletScore = null,
  tabletWeight = 0
) {
  const entries = [
    { score: desktopScore, weight: Number(desktopWeight || 0) },
    { score: mobileScore, weight: Number(mobileWeight || 0) },
    { score: tabletScore, weight: Number(tabletWeight || 0) },
  ].filter((e) => typeof e.score === 'number' && !Number.isNaN(e.score));

  if (entries.length === 0) return null;
  const active = entries.filter((e) => e.weight > 0);
  if (active.length === 0) {
    return Math.round((entries.reduce((s, e) => s + e.score, 0) / entries.length) * 10) / 10;
  }
  const totalW = active.reduce((s, e) => s + e.weight, 0);
  const sum = active.reduce((s, e) => s + e.score * e.weight, 0);
  return Math.round((sum / totalW) * 10) / 10;
}

export function resolveSiteWeightList(sites = [], mode = 'overall') {
  const baseList =
    mode === 'desktop' ? DESKTOP_WEIGHTS : mode === 'mobile' ? MOBILE_WEIGHTS : CATEGORY_WEIGHTS;

  const firstWithConfig = sites.find((s) => Array.isArray(s?.scores?.config?.enabledParameters));
  const config = firstWithConfig?.scores?.config;
  if (!config) return baseList;

  const enabledSet = new Set(config.enabledParameters);
  const filtered = baseList.filter((item) => enabledSet.has(item.deviceKey || item.key));
  if (filtered.length === 0) return baseList;

  const customWeights = config.parameterWeights || null;
  const rawTotal = filtered.reduce((sum, item) => {
    const k = item.deviceKey || item.key;
    const raw = customWeights && customWeights[k] !== undefined ? Number(customWeights[k]) : item.percent;
    return sum + Math.max(0, raw);
  }, 0);

  return filtered
    .map((item) => {
      const k = item.deviceKey || item.key;
      const raw = customWeights && customWeights[k] !== undefined ? Number(customWeights[k]) : item.percent;
      const normalizedPct =
        rawTotal > 0 ? Math.round((Math.max(0, raw) / rawTotal) * 1000) / 10 : Math.round((100 / filtered.length) * 10) / 10;
      return {
        ...item,
        percent: normalizedPct,
        weight: normalizedPct / 100,
      };
    })
    .filter((item) => item.percent > 0);
}

export function getScoreTier(score) {
  if (score === null || score === undefined || Number.isNaN(Number(score))) {
    return {
      label: 'Not Tested',
      tone: 'neutral',
      badgeClass: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-white/[0.08] dark:text-[#f5f5f7]/60 dark:border-white/[0.12]',
      barClass: 'bg-slate-400',
      textClass: 'text-slate-500 dark:text-[#f5f5f7]/55',
    };
  }
  const n = Number(score);
  if (n >= 80) {
    return {
      label: 'Good',
      tone: 'good',
      badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/70',
      barClass: 'bg-emerald-500',
      textClass: 'text-emerald-600 dark:text-emerald-400',
    };
  }
  if (n >= 60) {
    return {
      label: 'Average',
      tone: 'average',
      badgeClass: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/70',
      barClass: 'bg-amber-500',
      textClass: 'text-amber-600 dark:text-amber-400',
    };
  }
  return {
    label: 'Needs Work',
    tone: 'issue',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800/70',
    barClass: 'bg-rose-500',
    textClass: 'text-rose-600 dark:text-rose-400',
  };
}
