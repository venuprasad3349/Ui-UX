import { auditRepository } from '../db/auditRepository.js';
import { captureAndInspectSite } from './playwrightService.js';
import { runLighthouseAudit } from './lighthouseService.js';
import { runAxeAccessibilityAudit } from './axeService.js';
import { evaluateSiteWithVisionAi } from './visionAiService.js';
import { calculateSiteScores, rankSites } from './scoringService.js';
import { buildComparisonReport } from './reportService.js';

export async function runCapturePipeline(auditId) {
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
  }
}

export async function runAnalyzePipeline(auditId, overrideConfig = null, options = {}) {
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
        let aiEvaluation = null;

        if (!options.forceRefresh && (!currentScreenshots.desktopUrl || !currentMetrics.desktop?.tested)) {
          const cached = await auditRepository
            .findRecentCompletedSite(site.normalizedUrl || site.url, audit.id)
            .catch(() => null);
          if (cached) {
            console.log(`[Analyze] Reusing deterministic baseline for ${site.url} from ${cached.auditId}`);
            currentScreenshots = cached.screenshots;
            currentMetrics = cached.objectiveMetrics;
            aiEvaluation = cached.aiEvaluation;
          }
        }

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

        const needFullLighthouse =
          process.env.LIGHTHOUSE_MODE === 'full' && process.env.RENDER !== 'true';
        const hasDesktopVitals =
          currentMetrics.desktop?.lighthouse?.tested &&
          (!needFullLighthouse || currentMetrics.desktop.lighthouse.source !== 'playwright-vitals');
        const hasMobileVitals =
          currentMetrics.mobile?.lighthouse?.tested &&
          (!needFullLighthouse || currentMetrics.mobile.lighthouse.source !== 'playwright-vitals');

        let desktopLighthouse = currentMetrics.desktop?.lighthouse;
        let mobileLighthouse = currentMetrics.mobile?.lighthouse;
        if (!hasDesktopVitals || !hasMobileVitals) {
          console.log(`[Analyze] Lighthouse start: ${site.url}`);
          const lhResults = await runLighthouseAudit(site.url);
          desktopLighthouse = lhResults.desktop;
          mobileLighthouse = lhResults.mobile;
        }

        let desktopAxe = currentMetrics.desktop?.axe;
        if (!desktopAxe?.tested) {
          console.log(`[Analyze] Axe desktop start: ${site.url}`);
          desktopAxe = await runAxeAccessibilityAudit(site.url, 'desktop');
        }

        let mobileAxe = currentMetrics.mobile?.axe;
        if (!mobileAxe?.tested) {
          console.log(`[Analyze] Axe mobile start: ${site.url}`);
          mobileAxe = await runAxeAccessibilityAudit(site.url, 'mobile');
        }
        console.log(`[Analyze] Vision/Scoring start: ${site.url}`);

        currentMetrics = {
          ...currentMetrics,
          desktop: {
            ...(currentMetrics.desktop || {}),
            lighthouse: desktopLighthouse,
            axe: desktopAxe,
          },
          mobile: {
            ...(currentMetrics.mobile || {}),
            lighthouse: mobileLighthouse,
            axe: mobileAxe,
          },
        };

        if (!aiEvaluation) {
          aiEvaluation = await evaluateSiteWithVisionAi(
            { ...site, screenshots: currentScreenshots },
            currentMetrics,
            buffers
          );
        }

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
  }
}

