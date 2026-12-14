import { auditRepository } from '../db/auditRepository.js';
import { assertSafePublicUrl } from '../security/urlGuard.js';
import { captureAndInspectSite } from '../services/playwrightService.js';
import { runLighthouseAudit } from '../services/lighthouseService.js';
import { runAxeAccessibilityAudit } from '../services/axeService.js';
import { evaluateSiteWithVisionAi } from '../services/visionAiService.js';
import { calculateSiteScores, rankSites } from '../services/scoringService.js';
import { buildComparisonReport } from '../services/reportService.js';
import { streamAuditReportPdf } from '../services/pdfService.js';

const VALID_SLOTS = ['A', 'B', 'C', 'D', 'E'];
const inFlightJobs = new Set();

export async function listAudits(req, res, next) {
  try {
    const audits = await auditRepository.listAudits();
    res.json({
      storageMode: auditRepository.storageMode(),
      audits,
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
    res.json({ audit });
  } catch (err) {
    next(err);
  }
}

async function runCapturePipeline(auditId) {
  try {
    const audit = await auditRepository.getAuditById(auditId);
    if (!audit) return;

    for (const site of audit.sites) {
      await auditRepository.updateSite(audit.id, site.id, { status: 'capturing', errorMessage: null });
      try {
        const result = await captureAndInspectSite(audit.id, site);
        await auditRepository.updateSite(audit.id, site.id, {
          status: 'captured',
          screenshots: result.screenshots,
          objectiveMetrics: {
            ...(site.objectiveMetrics || {}),
            desktop: result.desktop,
            mobile: result.mobile,
            tablet: result.tablet,
          },
        });
      } catch (siteErr) {
        await auditRepository.updateSite(audit.id, site.id, {
          status: 'failed',
          errorMessage: siteErr.message,
        });
      }
    }

    const afterCapture = await auditRepository.getAuditById(audit.id);
    const anyCaptured = (afterCapture?.sites || []).some((s) => s.status === 'captured');
    const firstErr = (afterCapture?.sites || []).find((s) => s.errorMessage)?.errorMessage || null;
    await auditRepository.updateAuditStatus(
      audit.id,
      anyCaptured ? 'captured' : 'failed',
      anyCaptured ? {} : { errorMessage: firstErr || 'Screenshot capture failed for all sites.' }
    );
  } catch (err) {
    await auditRepository
      .updateAuditStatus(auditId, 'failed', { errorMessage: err.message })
      .catch(() => {});
  } finally {
    inFlightJobs.delete(`capture:${auditId}`);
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
      return res.status(202).json({ audit, async: true });
    }

    const updated = await auditRepository.updateAuditStatus(audit.id, 'capturing');
    inFlightJobs.add(`capture:${auditId}`);
    setImmediate(() => {
      runCapturePipeline(auditId);
    });

    res.status(202).json({ audit: updated, async: true });
  } catch (err) {
    next(err);
  }
}

async function runAnalyzePipeline(auditId, overrideConfig = null) {
  try {
    const audit = await auditRepository.getAuditById(auditId);
    if (!audit) return;

    for (const site of audit.sites) {
      const siteConfig = overrideConfig || site.scores?.config || {};
      await auditRepository.updateSite(audit.id, site.id, { status: 'analyzing', errorMessage: null });
      try {
        let currentMetrics = { ...(site.objectiveMetrics || {}) };
        let currentScreenshots = { ...(site.screenshots || {}) };
        let buffers = {};

        if (
          !currentScreenshots.desktopUrl ||
          !currentScreenshots.mobileUrl ||
          !currentMetrics.desktop?.tested ||
          !currentMetrics.mobile?.tested
        ) {
          const captureRes = await captureAndInspectSite(audit.id, site);
          currentScreenshots = captureRes.screenshots;
          buffers = captureRes.buffers;
          currentMetrics.desktop = captureRes.desktop;
          currentMetrics.mobile = captureRes.mobile;
          currentMetrics.tablet = captureRes.tablet;
        }

        // Run sequentially so only one Chromium instance is active at a time on memory-constrained hosts
        const lhResults = await runLighthouseAudit(site.url);
        const desktopAxe = await runAxeAccessibilityAudit(site.url, 'desktop');
        const mobileAxe = await runAxeAccessibilityAudit(site.url, 'mobile');

        currentMetrics = {
          ...currentMetrics,
          desktop: {
            ...(currentMetrics.desktop || {}),
            lighthouse: lhResults.desktop,
            axe: desktopAxe,
          },
          mobile: {
            ...(currentMetrics.mobile || {}),
            lighthouse: lhResults.mobile,
            axe: mobileAxe,
          },
        };

        const aiEvaluation = await evaluateSiteWithVisionAi(
          { ...site, screenshots: currentScreenshots },
          currentMetrics,
          buffers
        );

        const scores = calculateSiteScores(currentMetrics, aiEvaluation, siteConfig);

        await auditRepository.updateSite(audit.id, site.id, {
          status: 'completed',
          screenshots: currentScreenshots,
          objectiveMetrics: currentMetrics,
          aiEvaluation,
          scores,
        });
      } catch (siteErr) {
        await auditRepository.updateSite(audit.id, site.id, {
          status: 'failed',
          errorMessage: siteErr.message,
        });
      }
    }

    const refreshed = await auditRepository.getAuditById(audit.id);
    const completedSites = (refreshed.sites || []).filter((s) => s.status === 'completed');

    if (completedSites.length === 0) {
      const firstErr =
        (refreshed.sites || []).find((s) => s.errorMessage)?.errorMessage ||
        'Website analysis failed for all submitted URLs.';
      await auditRepository.updateAuditStatus(audit.id, 'failed', {
        winnerSiteId: null,
        errorMessage: firstErr,
      });
      return;
    }

    const ranked = rankSites(completedSites);
    for (const rankedSite of ranked) {
      await auditRepository.updateSite(audit.id, rankedSite.id, { scores: rankedSite.scores });
    }

    const withRanks = await auditRepository.getAuditById(audit.id);
    const report = buildComparisonReport({
      ...withRanks,
      sites: (withRanks.sites || []).filter((s) => s.status === 'completed'),
    });
    await auditRepository.saveComparisonReport(audit.id, report);

    const winnerSite = ranked[0];
    await auditRepository.updateAuditStatus(audit.id, 'completed', {
      winnerSiteId: winnerSite?.id || null,
      errorMessage: null,
    });
  } catch (err) {
    await auditRepository
      .updateAuditStatus(auditId, 'failed', { errorMessage: err.message })
      .catch(() => {});
  } finally {
    inFlightJobs.delete(`analyze:${auditId}`);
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
      return res.status(202).json({ audit, async: true });
    }

    const updated = await auditRepository.updateAuditStatus(audit.id, 'analyzing');
    inFlightJobs.add(`analyze:${auditId}`);
    const overrideConfig = req.body?.evaluationConfig || null;
    setImmediate(() => {
      runAnalyzePipeline(auditId, overrideConfig);
    });

    res.status(202).json({ audit: updated, async: true });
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

    const report = buildComparisonReport(created);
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

