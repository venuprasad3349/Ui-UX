import { fork } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditRepository } from '../db/auditRepository.js';
import { assertSafePublicUrl } from '../security/urlGuard.js';
import { rankSites } from '../services/scoringService.js';
import { buildComparisonReport } from '../services/reportService.js';
import { streamAuditReportPdf } from '../services/pdfService.js';
import {
  compareSitesScreenshotsWithAi,
  generateSectionRedesignConcept,
} from '../services/visionAiService.js';
import {
  initAuditProgress,
  getAuditProgress,
  applyProgressEvent,
  subscribeAuditEvents,
} from '../services/progressService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WORKER_PATH = path.resolve(__dirname, '../workers/auditWorker.js');

const VALID_SLOTS = ['A', 'B', 'C', 'D', 'E'];
const inFlightJobs = new Set();
const MAX_CONCURRENT_WORKERS = process.env.RENDER === 'true' ? 1 : 2;
let activeWorkers = 0;
const workerQueue = [];

function drainWorkerQueue() {
  while (activeWorkers < MAX_CONCURRENT_WORKERS && workerQueue.length > 0) {
    const task = workerQueue.shift();
    activeWorkers += 1;
    task().finally(() => {
      activeWorkers -= 1;
      drainWorkerQueue();
    });
  }
}

function enqueueWorkerJob(jobKey, mode, auditId, extraArgs = null) {
  inFlightJobs.add(jobKey);

  const runWorker = () =>
    new Promise((resolve) => {
      const args = [mode, auditId];
      if (Array.isArray(extraArgs)) {
        args.push(...extraArgs.filter((arg) => arg !== null && arg !== undefined));
      } else if (extraArgs) {
        args.push(extraArgs);
      }

      const child = fork(WORKER_PATH, args, {
        env: {
          ...process.env,
          NODE_OPTIONS: '--max-old-space-size=128',
        },
        stdio: ['inherit', 'inherit', 'inherit', 'ipc'],
      });

      child.on('message', (msg) => {
        if (msg?.type === 'audit:progress' && msg.payload) {
          applyProgressEvent(msg.payload);
        }
      });

      child.on('error', async (err) => {
        console.error(`[Worker spawn error] ${jobKey}:`, err);
        await markStaleAuditFailed(auditId, mode, `Failed to start audit worker: ${err.message}`);
        applyProgressEvent({
          auditId,
          status: 'failed',
          outcome: 'failed',
          stage: 'failed',
          stageLabel: 'Failed',
          message: `Worker failed to start: ${err.message}`,
        });
        resolve();
      });

      child.on('exit', async (code, signal) => {
        if (code !== 0 || signal) {
          const reason =
            signal === 'SIGKILL'
              ? 'Browser exceeded available container memory while auditing this page.'
              : `Audit worker exited unexpectedly (code=${code}, signal=${signal}).`;
          console.error(`[Worker exit] ${jobKey}: ${reason}`);
          await markStaleAuditFailed(auditId, mode, reason);
          applyProgressEvent({
            auditId,
            status: 'failed',
            outcome: 'failed',
            stage: 'failed',
            stageLabel: 'Failed',
            message: reason,
          });
        }
        inFlightJobs.delete(jobKey);
        resolve();
      });
    });

  workerQueue.push(runWorker);
  drainWorkerQueue();
}

async function markStaleAuditFailed(auditId, mode, reason) {
  try {
    const activeState = mode === 'capture' ? 'capturing' : 'analyzing';
    const audit = await auditRepository.getAuditById(auditId);
    if (!audit || audit.status !== activeState) return;

    for (const site of audit.sites || []) {
      if (site.status === activeState || site.status === 'pending') {
        await auditRepository.updateSite(auditId, site.id, {
          status: 'failed',
          errorMessage: reason,
        });
      }
    }

    await auditRepository.updateAuditStatus(auditId, 'failed', {
      errorMessage: reason,
    });
  } catch (err) {
    console.error('[markStaleAuditFailed Error]', err);
  }
}

export async function listAudits(req, res, next) {
  try {
    const audits = await auditRepository.listAudits();
    const enriched = audits.map((a) => ({
      ...a,
      progress: getAuditProgress(a.id, a),
    }));
    res.json({
      storageMode: auditRepository.storageMode(),
      audits: enriched,
    });
  } catch (err) {
    next(err);
  }
}

export async function createAudit(req, res, next) {
  try {
    const { title, sites, evaluationConfig } = req.body || {};
    if (!Array.isArray(sites) || sites.length < 1 || sites.length > 5) {
      return res.status(400).json({ error: 'You must provide between 1 and 5 website entries.' });
    }

    const validatedSites = [];
    const seenUrls = new Set();

    for (let i = 0; i < sites.length; i += 1) {
      const entry = sites[i] || {};
      const slot = VALID_SLOTS.includes(entry.slot) ? entry.slot : VALID_SLOTS[i];
      const developerLabel = String(entry.developerLabel || `Developer ${slot}`).trim();
      const normalizedUrl = await assertSafePublicUrl(entry.url);

      if (seenUrls.has(normalizedUrl)) {
        return res.status(400).json({ error: `Duplicate URL submitted: ${normalizedUrl}` });
      }
      seenUrls.add(normalizedUrl);

      validatedSites.push({
        slot,
        developerLabel,
        url: normalizedUrl,
        normalizedUrl,
      });
    }

    const audit = await auditRepository.createAudit({
      title: String(title || 'UI/UX Benchmark Comparison').trim(),
      sites: validatedSites,
    });

    if (evaluationConfig && typeof evaluationConfig === 'object') {
      for (const s of audit.sites || []) {
        await auditRepository.updateSite(audit.id, s.id, {
          scores: { config: evaluationConfig },
        });
      }
      const updated = await auditRepository.getAuditById(audit.id);
      return res.status(201).json({ audit: updated });
    }

    res.status(201).json({ audit });
  } catch (err) {
    if (err.message.includes('Blocked') || err.message.includes('Invalid URL') || err.message.includes('DNS')) {
      return res.status(400).json({ error: err.message });
    }
    next(err);
  }
}

export async function getAudit(req, res, next) {
  try {
    const audit = await auditRepository.getAuditById(req.params.id);
    if (!audit) {
      return res.status(404).json({ error: 'Audit not found.' });
    }
    const progress = getAuditProgress(audit.id, audit);
    res.json({ audit: { ...audit, progress, outcome: progress?.outcome || audit.status } });
  } catch (err) {
    next(err);
  }
}

export async function getAuditProgressSnapshot(req, res, next) {
  try {
    const audit = await auditRepository.getAuditById(req.params.id);
    if (!audit) {
      return res.status(404).json({ error: 'Audit not found.' });
    }
    res.json({ progress: getAuditProgress(audit.id, audit) });
  } catch (err) {
    next(err);
  }
}

export async function streamAuditEvents(req, res, next) {
  try {
    const audit = await auditRepository.getAuditById(req.params.id);
    if (!audit) {
      return res.status(404).json({ error: 'Audit not found.' });
    }
    subscribeAuditEvents(audit.id, req, res, audit);
  } catch (err) {
    next(err);
  }
}

export async function captureAuditScreenshots(req, res, next) {
  const auditId = req.params.id;
  try {
    const audit = await auditRepository.getAuditById(auditId);
    if (!audit) {
      return res.status(404).json({ error: 'Audit not found.' });
    }

    if (inFlightJobs.has(`capture:${auditId}`)) {
      return res.status(202).json({
        audit: { ...audit, progress: getAuditProgress(audit.id, audit) },
        async: true,
      });
    }

    const updated = await auditRepository.updateAuditStatus(audit.id, 'capturing');
    const progress = initAuditProgress(updated, 'capture');
    enqueueWorkerJob(`capture:${auditId}`, 'capture', auditId);

    res.status(202).json({ audit: { ...updated, progress }, async: true });
  } catch (err) {
    next(err);
  }
}

export async function analyzeAudit(req, res, next) {
  const auditId = req.params.id;
  try {
    const audit = await auditRepository.getAuditById(auditId);
    if (!audit) {
      return res.status(404).json({ error: 'Audit not found.' });
    }

    if (inFlightJobs.has(`analyze:${auditId}`)) {
      return res.status(202).json({
        audit: { ...audit, progress: getAuditProgress(audit.id, audit) },
        async: true,
      });
    }

    const updated = await auditRepository.updateAuditStatus(audit.id, 'analyzing');
    const overrideConfig = req.body?.evaluationConfig ? JSON.stringify(req.body.evaluationConfig) : null;
    const forceRefresh = Boolean(req.body?.forceRefresh);
    const workerArgs = [];
    if (overrideConfig || forceRefresh) {
      workerArgs.push(overrideConfig || 'null');
      if (forceRefresh) workerArgs.push('--force-refresh');
    }
    const progress = initAuditProgress(updated, 'analyze');
    enqueueWorkerJob(`analyze:${auditId}`, 'analyze', auditId, workerArgs);

    res.status(202).json({ audit: { ...updated, progress }, async: true });
  } catch (err) {
    next(err);
  }
}

export async function retryFailedAudit(req, res, next) {
  const auditId = req.params.id;
  try {
    const audit = await auditRepository.getAuditById(auditId);
    if (!audit) {
      return res.status(404).json({ error: 'Audit not found.' });
    }
    if (inFlightJobs.has(`analyze:${auditId}`)) {
      return res.status(202).json({
        audit: { ...audit, progress: getAuditProgress(audit.id, audit) },
        async: true,
      });
    }

    const updated = await auditRepository.updateAuditStatus(audit.id, 'analyzing', { errorMessage: null });
    const progress = initAuditProgress(updated, 'analyze');
    enqueueWorkerJob(`analyze:${auditId}`, 'analyze', auditId, ['null', '--force-refresh', '--only-incomplete']);
    res.status(202).json({ audit: { ...updated, progress }, async: true });
  } catch (err) {
    next(err);
  }
}

export async function compareAudit(req, res, next) {
  try {
    const audit = await auditRepository.getAuditById(req.params.id);
    if (!audit) {
      return res.status(404).json({ error: 'Audit not found.' });
    }
    const desktopWeight =
      req.query.desktopWeight !== undefined ? Number(req.query.desktopWeight) : undefined;
    const mobileWeight =
      req.query.mobileWeight !== undefined ? Number(req.query.mobileWeight) : undefined;
    const weightsConfig =
      desktopWeight !== undefined && mobileWeight !== undefined
        ? { desktopWeight, mobileWeight }
        : {};

    const ranked = rankSites(audit.sites, weightsConfig);
    res.json({
      auditId: audit.id,
      title: audit.title,
      status: audit.status,
      weights: ranked[0]?.scores?.weights || { desktop: 0.4, mobile: 0.6 },
      ranking: ranked.map((s) => ({
        slot: s.slot,
        developer: s.developerLabel,
        url: s.url,
        status: s.status,
        overall: s.scores?.overall ?? null,
        rank: s.scores?.rank ?? null,
        desktop: s.scores?.desktop || null,
        mobile: s.scores?.mobile || null,
        screenshots: s.screenshots || {},
        scores: s.scores || {},
      })),
    });
  } catch (err) {
    next(err);
  }
}

export async function getAuditReport(req, res, next) {
  try {
    const audit = await auditRepository.getAuditById(req.params.id);
    if (!audit) {
      return res.status(404).json({ error: 'Audit not found.' });
    }

    const report = audit.report || buildComparisonReport(audit);

    if (req.query.format === 'pdf') {
      return streamAuditReportPdf(res, audit, report);
    }

    res.json({ auditId: audit.id, report });
  } catch (err) {
    next(err);
  }
}

export async function deleteAudit(req, res, next) {
  try {
    const existing = await auditRepository.getAuditById(req.params.id);
    if (!existing) {
      return res.status(404).json({ error: 'Audit not found.' });
    }
    await auditRepository.deleteAudit(req.params.id);
    res.json({ deleted: true, id: req.params.id });
  } catch (err) {
    next(err);
  }
}

export async function compareSelectedAudits(req, res, next) {
  try {
    const { auditIds, title } = req.body || {};
    if (!Array.isArray(auditIds) || auditIds.length < 2) {
      return res.status(400).json({ error: 'Select at least 2 audits from the dashboard to compare.' });
    }

    const collectedSites = [];
    for (const id of auditIds) {
      const audit = await auditRepository.getAuditById(id);
      if (!audit) continue;
      for (const site of audit.sites || []) {
        if (site.status === 'completed') {
          collectedSites.push({
            ...site,
            developerLabel: site.developerLabel || audit.title,
          });
        }
      }
    }

    if (collectedSites.length < 2) {
      return res.status(400).json({
        error: 'At least 2 completed website audits are required to build a comparison.',
      });
    }
    if (collectedSites.length > 5) {
      return res.status(400).json({
        error: 'You can compare up to 5 websites at a time.',
      });
    }

    const slottedSites = collectedSites.map((site, idx) => ({
      ...site,
      slot: VALID_SLOTS[idx],
    }));

    const ranked = rankSites(slottedSites);
    const autoTitle =
      String(title || '').trim() ||
      `Comparison: ${ranked.map((s) => s.developerLabel).join(' vs ')}`;

    const created = await auditRepository.createCombinedAudit({
      title: autoTitle.slice(0, 120),
      sites: ranked,
    });

    const screenshotComparison =
      created.sites?.length >= 2
        ? await compareSitesScreenshotsWithAi(created.sites).catch(() => null)
        : null;
    const report = buildComparisonReport({ ...created, screenshotComparison });
    await auditRepository.saveComparisonReport(created.id, report);

    const winnerSite = created.sites.find((s) => s.slot === report.winnerSlot);
    const finalAudit = await auditRepository.updateAuditStatus(created.id, 'completed', {
      winnerSiteId: winnerSite?.id || null,
      errorMessage: null,
    });

    res.status(201).json({ audit: finalAudit });
  } catch (err) {
    next(err);
  }
}

export async function getDeveloperLeaderboard(req, res, next) {
  try {
    const audits = await auditRepository.listAudits();
    const entries = [];
    for (const audit of audits) {
      if (audit.status !== 'completed') continue;
      for (const site of audit.sites || []) {
        if (site.status !== 'completed' || typeof site.scores?.overall !== 'number') continue;
        entries.push({
          auditId: audit.id,
          auditTitle: audit.title,
          createdAt: audit.createdAt,
          slot: site.slot,
          developerLabel: site.developerLabel,
          url: site.url,
          overall: site.scores?.overall ?? null,
          desktopScore: site.scores?.desktop?.score ?? null,
          mobileScore: site.scores?.mobile?.score ?? null,
          tabletScore: site.scores?.tablet?.score ?? null,
          visualDesign: site.scores?.visualDesign ?? null,
          userExperience: site.scores?.userExperience ?? null,
          accessibility: site.scores?.accessibility ?? null,
          performance: site.scores?.performance ?? null,
          navigationFunctionality: site.scores?.navigationFunctionality ?? null,
          stability: site.scores?.stability ?? null,
          designDnaScore: site.objectiveMetrics?.designDna?.consistencyScore ?? null,
          uxCompletionRate: site.objectiveMetrics?.uxJourneys?.overallCompletionRate ?? null,
          bugCount: site.objectiveMetrics?.bugReport?.total ?? null,
        });
      }
    }
    entries.sort((a, b) => (b.overall ?? -1) - (a.overall ?? -1));
    const leaderboard = entries.map((item, idx) => ({ rank: idx + 1, ...item }));
    res.json({ totalEntries: leaderboard.length, leaderboard });
  } catch (err) {
    next(err);
  }
}

export async function runAuditScreenshotComparison(req, res, next) {
  try {
    const audit = await auditRepository.getAuditById(req.params.id);
    if (!audit) {
      return res.status(404).json({ error: 'Audit not found.' });
    }
    const completedSites = (audit.sites || []).filter((s) => s.status === 'completed');
    const comparison = await compareSitesScreenshotsWithAi(completedSites);
    const updatedReport = buildComparisonReport({
      ...audit,
      sites: completedSites,
      screenshotComparison: comparison,
    });
    await auditRepository.saveComparisonReport(audit.id, updatedReport);
    res.json({ auditId: audit.id, screenshotComparison: comparison });
  } catch (err) {
    next(err);
  }
}

export async function generateSiteRedesign(req, res, next) {
  try {
    const { id, slot } = req.params;
    const audit = await auditRepository.getAuditById(id);
    if (!audit) {
      return res.status(404).json({ error: 'Audit not found.' });
    }
    const site = (audit.sites || []).find((s) => s.slot.toUpperCase() === String(slot).toUpperCase());
    if (!site) {
      return res.status(404).json({ error: `Website slot "${slot}" not found in audit.` });
    }
    const { section, viewport, issueHint } = req.body || {};
    const concept = await generateSectionRedesignConcept(site, { section, viewport, issueHint });
    const existingConcepts = Array.isArray(site.aiEvaluation?.redesignConcepts)
      ? site.aiEvaluation.redesignConcepts
      : [];
    const nextAiEvaluation = {
      ...(site.aiEvaluation || {}),
      redesignConcepts: [concept, ...existingConcepts].slice(0, 8),
    };
    await auditRepository.updateSite(audit.id, site.id, { aiEvaluation: nextAiEvaluation });
    res.status(201).json({
      auditId: audit.id,
      slot: site.slot,
      concept,
      redesignConcepts: nextAiEvaluation.redesignConcepts,
    });
  } catch (err) {
    next(err);
  }
}

