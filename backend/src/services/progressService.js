import { EventEmitter } from 'node:events';

export const AUDIT_STAGES = [
  { key: 'queued', label: 'Queued' },
  { key: 'initializing_browser', label: 'Initializing Browser' },
  { key: 'loading_website', label: 'Website Loading' },
  { key: 'capturing_screenshots', label: 'Capturing Screenshots' },
  { key: 'responsive_analysis', label: 'Responsive Analysis' },
  { key: 'ux_journey_testing', label: 'UX Journey Testing' },
  { key: 'accessibility_testing', label: 'Accessibility Testing' },
  { key: 'performance_testing', label: 'Performance Testing' },
  { key: 'ai_visual_analysis', label: 'AI Visual Analysis' },
  { key: 'generating_recommendations', label: 'Generating Recommendations' },
  { key: 'finalizing_results', label: 'Finalizing Results' },
  { key: 'completed', label: 'Completed' },
];

const STAGE_INDEX = new Map(AUDIT_STAGES.map((s, idx) => [s.key, idx]));

const emitter = new EventEmitter();
emitter.setMaxListeners(100);

const progressStore = new Map();
const historicalSiteDurationsMs = [];

function createInitialSiteProgress(site) {
  return {
    slot: site.slot,
    developerLabel: site.developerLabel || `Website ${site.slot}`,
    url: site.url,
    status: site.status || 'pending',
    stage: 'queued',
    stageLabel: 'Queued',
    message: 'Waiting in audit queue',
    viewports: {
      desktop: 'pending',
      laptop: 'pending',
      tablet: 'pending',
      mobile: 'pending',
      smallMobile: 'pending',
    },
    checks: {
      screenshots: 'pending',
      uxJourneys: 'pending',
      accessibility: 'pending',
      performance: 'pending',
      aiVisual: 'pending',
      recommendations: 'pending',
    },
    uxStats: {
      passed: 0,
      failed: 0,
      pending: 4,
    },
    error: site.errorMessage || null,
  };
}

export function getAverageSiteDurationMs() {
  if (historicalSiteDurationsMs.length < 1) return null;
  const sum = historicalSiteDurationsMs.reduce((a, b) => a + b, 0);
  return Math.round(sum / historicalSiteDurationsMs.length);
}

export function recordSiteDurationMs(ms) {
  if (typeof ms !== 'number' || Number.isNaN(ms) || ms <= 0) return;
  historicalSiteDurationsMs.push(ms);
  if (historicalSiteDurationsMs.length > 25) {
    historicalSiteDurationsMs.shift();
  }
}

function computeProgressPercent(snapshot) {
  if (snapshot.outcome === 'completed' || snapshot.outcome === 'partially_completed') {
    return 100;
  }
  const siteList = Object.values(snapshot.sites || {});
  const totalSites = Math.max(1, siteList.length);
  const perSiteTotal = AUDIT_STAGES.length - 1;
  let units = 0;

  for (const s of siteList) {
    if (s.status === 'completed' || s.status === 'failed') {
      units += perSiteTotal;
    } else {
      const idx = STAGE_INDEX.get(s.stage) ?? 0;
      units += Math.min(perSiteTotal - 0.5, idx);
    }
  }

  const pct = Math.round((units / (totalSites * perSiteTotal)) * 100);
  if (snapshot.status === 'failed') {
    return Math.min(95, Math.max(0, pct));
  }
  return Math.min(95, Math.max(2, pct));
}

export function initAuditProgress(audit, mode = 'analyze') {
  const sitesMap = {};
  for (const site of audit?.sites || []) {
    sitesMap[site.slot] = createInitialSiteProgress(site);
  }

  const avgMs = getAverageSiteDurationMs();
  const totalSites = Math.max(1, (audit?.sites || []).length);

  const snapshot = {
    auditId: audit.id,
    mode,
    status: 'queued',
    outcome: 'running',
    stage: 'queued',
    stageLabel: 'Queued',
    message: `Audit queued (${totalSites} website${totalSites === 1 ? '' : 's'})`,
    currentSite: null,
    completedCount: 0,
    failedCount: 0,
    totalCount: totalSites,
    progressPercent: 2,
    estimatedDurationMs: avgMs ? avgMs * totalSites : null,
    estimatedRemainingMs: avgMs ? avgMs * totalSites : null,
    sites: sitesMap,
    startedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  progressStore.set(audit.id, snapshot);
  emitter.emit(`progress:${audit.id}`, snapshot);
  return snapshot;
}

export function getAuditProgress(auditId, auditRecord = null) {
  const cached = progressStore.get(auditId);
  if (cached) return cached;

  if (!auditRecord) return null;

  // Reconstruct real progress snapshot from persisted DB audit when navigating back or after restart
  const sites = auditRecord.sites || [];
  const sitesMap = {};
  let completedCount = 0;
  let failedCount = 0;

  for (const s of sites) {
    const isDone = s.status === 'completed';
    const isFail = s.status === 'failed';
    if (isDone) completedCount += 1;
    if (isFail) failedCount += 1;

    const d = s.objectiveMetrics?.desktop;
    const m = s.objectiveMetrics?.mobile;
    const t = s.objectiveMetrics?.tablet;
    const vps = s.objectiveMetrics?.viewports || {};
    const jD = s.objectiveMetrics?.uxJourneys?.desktop;
    const jM = s.objectiveMetrics?.uxJourneys?.mobile;
    const passedUx = (jD?.passedCount || 0) + (jM?.passedCount || 0);
    const failedUx = (jD?.failedCount || 0) + (jM?.failedCount || 0);

    sitesMap[s.slot] = {
      slot: s.slot,
      developerLabel: s.developerLabel,
      url: s.url,
      status: s.status,
      stage: isDone ? 'completed' : isFail ? 'failed' : s.status,
      stageLabel: isDone ? 'Completed' : isFail ? 'Failed' : s.status === 'analyzing' ? 'Analyzing' : 'Queued',
      message: s.errorMessage || (isDone ? 'Analysis complete' : 'In progress'),
      viewports: {
        desktop: d?.tested ? 'passed' : isDone ? 'failed' : 'pending',
        laptop: vps.laptop?.tested ? 'passed' : isDone ? 'not_tested' : 'pending',
        tablet: t?.tested ? 'passed' : isDone ? 'not_tested' : 'pending',
        mobile: m?.tested ? 'passed' : isDone ? 'failed' : 'pending',
        smallMobile: vps.smallMobile?.tested ? 'passed' : isDone ? 'not_tested' : 'pending',
      },
      checks: {
        screenshots: s.screenshots?.desktopUrl ? 'passed' : isDone ? 'failed' : 'pending',
        uxJourneys: jD?.tested || jM?.tested ? 'passed' : isDone ? 'not_tested' : 'pending',
        accessibility: d?.axe?.tested || m?.axe?.tested ? 'passed' : isDone ? 'failed' : 'pending',
        performance: d?.lighthouse?.tested || m?.lighthouse?.tested ? 'passed' : isDone ? 'failed' : 'pending',
        aiVisual: s.aiEvaluation?.desktop?.tested ? 'passed' : isDone ? 'failed' : 'pending',
        recommendations: (s.aiEvaluation?.structuredRecommendations?.length || 0) > 0 ? 'passed' : isDone ? 'not_tested' : 'pending',
      },
      uxStats: {
        passed: passedUx,
        failed: failedUx,
        pending: isDone || isFail ? 0 : 4,
      },
      error: s.errorMessage || null,
    };
  }

  const partialCheck =
    auditRecord.status === 'completed' &&
    (failedCount > 0 ||
      auditRecord.report?.outcome === 'partially_completed' ||
      sites.some(
        (s) =>
          s.status === 'completed' &&
          (!s.objectiveMetrics?.desktop?.tested ||
            !s.objectiveMetrics?.mobile?.tested ||
            !s.objectiveMetrics?.desktop?.lighthouse?.tested ||
            !s.objectiveMetrics?.desktop?.axe?.tested)
      ));

  const outcome =
    auditRecord.status === 'failed'
      ? 'failed'
      : partialCheck
      ? 'partially_completed'
      : auditRecord.status === 'completed'
      ? 'completed'
      : 'running';

  return {
    auditId: auditRecord.id,
    status: auditRecord.status,
    outcome,
    stage: auditRecord.status === 'completed' ? 'completed' : auditRecord.status,
    stageLabel:
      outcome === 'partially_completed'
        ? 'Partially Completed'
        : auditRecord.status === 'completed'
        ? 'Completed'
        : auditRecord.status === 'failed'
        ? 'Failed'
        : 'Analyzing',
    message: auditRecord.errorMessage || `Processed ${completedCount}/${sites.length} site(s)`,
    currentSite: null,
    completedCount,
    failedCount,
    totalCount: sites.length,
    progressPercent: outcome === 'completed' || outcome === 'partially_completed' ? 100 : 15,
    estimatedDurationMs: null,
    estimatedRemainingMs: null,
    sites: sitesMap,
    startedAt: auditRecord.createdAt,
    updatedAt: auditRecord.updatedAt,
  };
}

export function applyProgressEvent(event) {
  if (!event || !event.auditId) return null;
  const existing = progressStore.get(event.auditId) || {
    auditId: event.auditId,
    status: 'running',
    outcome: 'running',
    stage: 'queued',
    stageLabel: 'Queued',
    message: '',
    currentSite: null,
    completedCount: 0,
    failedCount: 0,
    totalCount: 1,
    progressPercent: 2,
    estimatedDurationMs: null,
    estimatedRemainingMs: null,
    sites: {},
    startedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const next = {
    ...existing,
    sites: { ...existing.sites },
    updatedAt: new Date().toISOString(),
  };

  if (event.siteDurationMs) {
    recordSiteDurationMs(event.siteDurationMs);
  }

  if (event.slot) {
    const prevSite = next.sites[event.slot] || createInitialSiteProgress({ slot: event.slot, url: event.url, developerLabel: event.developerLabel });
    const stageMeta = AUDIT_STAGES.find((s) => s.key === event.stage);
    const updatedSite = {
      ...prevSite,
      ...(event.sitePatch || {}),
      viewports: { ...prevSite.viewports, ...(event.viewports || {}) },
      checks: { ...prevSite.checks, ...(event.checks || {}) },
      uxStats: { ...prevSite.uxStats, ...(event.uxStats || {}) },
    };
    if (event.stage) {
      updatedSite.stage = event.stage;
      updatedSite.stageLabel = event.stageLabel || stageMeta?.label || event.stage;
    }
    if (event.message) updatedSite.message = event.message;
    if (event.siteStatus) updatedSite.status = event.siteStatus;
    if (event.error !== undefined) updatedSite.error = event.error;
    next.sites[event.slot] = updatedSite;
    next.currentSite =
      updatedSite.status === 'completed' || updatedSite.status === 'failed'
        ? next.currentSite
        : { slot: updatedSite.slot, developerLabel: updatedSite.developerLabel, url: updatedSite.url };
  }

  if (event.stage) {
    const stageMeta = AUDIT_STAGES.find((s) => s.key === event.stage);
    next.stage = event.stage;
    next.stageLabel = event.stageLabel || stageMeta?.label || event.stage;
  }
  if (event.message) next.message = event.message;
  if (event.status) next.status = event.status;
  if (event.outcome) next.outcome = event.outcome;

  const siteValues = Object.values(next.sites);
  next.totalCount = Math.max(next.totalCount, siteValues.length);
  next.completedCount = siteValues.filter((s) => s.status === 'completed').length;
  next.failedCount = siteValues.filter((s) => s.status === 'failed').length;
  next.progressPercent = computeProgressPercent(next);

  const avgMs = getAverageSiteDurationMs();
  if (avgMs && next.outcome === 'running') {
    const remainingSites = Math.max(0, next.totalCount - next.completedCount - next.failedCount);
    const stageIdx = STAGE_INDEX.get(next.stage) ?? 0;
    const currentFracRemaining = Math.max(0.1, 1 - stageIdx / (AUDIT_STAGES.length - 1));
    next.estimatedDurationMs = avgMs * next.totalCount;
    next.estimatedRemainingMs = Math.round(
      avgMs * Math.max(0, remainingSites - 1 + currentFracRemaining)
    );
  } else if (next.outcome !== 'running') {
    next.estimatedRemainingMs = 0;
    next.currentSite = null;
  }

  progressStore.set(event.auditId, next);
  emitter.emit(`progress:${event.auditId}`, next);
  return next;
}

export function emitProgress(event) {
  if (typeof process.send === 'function') {
    try {
      process.send({ type: 'audit:progress', payload: event });
    } catch {
      // ignore closed IPC channel
    }
  }
  return applyProgressEvent(event);
}

export function subscribeAuditEvents(auditId, req, res, fallbackRecord = null) {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const sendEvent = (snapshot) => {
    if (!snapshot || res.writableEnded) return;
    res.write(`event: progress\ndata: ${JSON.stringify(snapshot)}\n\n`);
  };

  const initial = getAuditProgress(auditId, fallbackRecord);
  if (initial) sendEvent(initial);

  const onProgress = (snapshot) => sendEvent(snapshot);
  emitter.on(`progress:${auditId}`, onProgress);

  const heartbeat = setInterval(() => {
    if (!res.writableEnded) {
      res.write(`: heartbeat ${Date.now()}\n\n`);
    }
  }, 15000);
  heartbeat.unref?.();

  req.on('close', () => {
    clearInterval(heartbeat);
    emitter.off(`progress:${auditId}`, onProgress);
    if (!res.writableEnded) res.end();
  });
}

