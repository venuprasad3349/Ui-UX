import { auditRepository } from '../db/auditRepository.js';
import { captureAndInspectSite } from './playwrightService.js';
import { runLighthouseAudit } from './lighthouseService.js';
import { runAxeAccessibilityAudit } from './axeService.js';
import { evaluateSiteWithVisionAi, compareSitesScreenshotsWithAi } from './visionAiService.js';
import { calculateSiteScores, rankSites } from './scoringService.js';
import { buildComparisonReport } from './reportService.js';
import { emitProgress } from './progressService.js';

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
            viewports: result.viewports,
            designDna: result.designDna,
            uxJourneys: result.uxJourneys,
            bugReport: result.bugReport,
            visualHotspots: result.visualHotspots,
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
      if (options.onlyIncomplete && site.status === 'completed') {
        emitProgress({
          auditId: audit.id,
          slot: site.slot,
          url: site.url,
          developerLabel: site.developerLabel,
          siteStatus: 'completed',
          stage: 'completed',
          message: `Preserved previously completed results for ${site.developerLabel}.`,
        });
        continue;
      }

      const siteStartMs = Date.now();
      const siteConfig = overrideConfig || site.scores?.config || {};
      await auditRepository.updateSite(audit.id, site.id, { status: 'analyzing', errorMessage: null });
      emitProgress({
        auditId: audit.id,
        slot: site.slot,
        url: site.url,
        developerLabel: site.developerLabel,
        status: 'running',
        siteStatus: 'analyzing',
        stage: 'initializing_browser',
        message: `Starting analysis for Website ${site.slot} (${site.developerLabel})...`,
      });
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
            emitProgress({
              auditId: audit.id,
              slot: site.slot,
              stage: 'ai_visual_analysis',
              message: `Reusing verified baseline telemetry for ${site.developerLabel}...`,
              viewports: { desktop: 'passed', laptop: 'passed', tablet: 'passed', mobile: 'passed', smallMobile: 'passed' },
              checks: { screenshots: 'passed', uxJourneys: 'passed', accessibility: 'passed', performance: 'passed' },
            });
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
          currentMetrics.viewports = captureRes.viewports;
          currentMetrics.designDna = captureRes.designDna;
          currentMetrics.uxJourneys = captureRes.uxJourneys;
          currentMetrics.bugReport = captureRes.bugReport;
          currentMetrics.visualHotspots = captureRes.visualHotspots;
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
          emitProgress({
            auditId: audit.id,
            slot: site.slot,
            stage: 'performance_testing',
            message: `Running Lighthouse Desktop & Mobile performance audits for ${site.developerLabel}...`,
            checks: { performance: 'running' },
          });
          const lhResults = await runLighthouseAudit(site.url);
          desktopLighthouse = lhResults.desktop;
          mobileLighthouse = lhResults.mobile;
        }

        let desktopAxe = currentMetrics.desktop?.axe;
        if (!desktopAxe?.tested) {
          console.log(`[Analyze] Axe desktop start: ${site.url}`);
          emitProgress({
            auditId: audit.id,
            slot: site.slot,
            stage: 'accessibility_testing',
            message: `Running Desktop accessibility scan for ${site.developerLabel}...`,
            checks: { accessibility: 'running' },
          });
          desktopAxe = await runAxeAccessibilityAudit(site.url, 'desktop');
        }

        let mobileAxe = currentMetrics.mobile?.axe;
        if (!mobileAxe?.tested) {
          console.log(`[Analyze] Axe mobile start: ${site.url}`);
          mobileAxe = await runAxeAccessibilityAudit(site.url, 'mobile');
        }
        console.log(`[Analyze] Vision/Scoring start: ${site.url}`);
        emitProgress({
          auditId: audit.id,
          slot: site.slot,
          stage: 'ai_visual_analysis',
          message: `Running AI Visual Intelligence & design analysis for ${site.developerLabel}...`,
          checks: {
            performance: desktopLighthouse?.tested || mobileLighthouse?.tested ? 'passed' : 'failed',
            accessibility: desktopAxe?.tested || mobileAxe?.tested ? 'passed' : 'failed',
            aiVisual: 'running',
          },
        });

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

        emitProgress({
          auditId: audit.id,
          slot: site.slot,
          stage: 'generating_recommendations',
          message: `Generating prioritized recommendations & weighted scores for ${site.developerLabel}...`,
          checks: { aiVisual: 'passed', recommendations: 'running' },
        });
        const scores = calculateSiteScores(currentMetrics, aiEvaluation, siteConfig);

        await auditRepository.updateSite(audit.id, site.id, {
          status: 'completed',
          screenshots: currentScreenshots,
          objectiveMetrics: currentMetrics,
          aiEvaluation,
          scores,
        });
        emitProgress({
          auditId: audit.id,
          slot: site.slot,
          siteStatus: 'completed',
          stage: 'completed',
          message: `Completed Website ${site.slot} (${site.developerLabel}) — Score ${scores.overall ?? 'Not Tested'}/100.`,
          checks: { recommendations: 'passed' },
          siteDurationMs: Date.now() - siteStartMs,
        });
      } catch (siteErr) {
        await auditRepository.updateSite(audit.id, site.id, {
          status: 'failed',
          errorMessage: siteErr.message,
        });
        emitProgress({
          auditId: audit.id,
          slot: site.slot,
          siteStatus: 'failed',
          stage: 'failed',
          error: siteErr.message,
          message: `Website ${site.slot} (${site.developerLabel}) failed: ${siteErr.message}`,
        });
      }
    }

    const refreshed = await auditRepository.getAuditById(audit.id);
    const completedSites = (refreshed.sites || []).filter((s) => s.status === 'completed');
    const failedSites = (refreshed.sites || []).filter((s) => s.status === 'failed');

    if (completedSites.length === 0) {
      const firstErr =
        (refreshed.sites || []).find((s) => s.errorMessage)?.errorMessage ||
        'Website analysis failed for all submitted URLs.';
      await auditRepository.updateAuditStatus(audit.id, 'failed', {
        winnerSiteId: null,
        errorMessage: firstErr,
      });
      emitProgress({
        auditId: audit.id,
        status: 'failed',
        outcome: 'failed',
        stage: 'failed',
        stageLabel: 'Failed',
        message: firstErr,
      });
      return;
    }

    emitProgress({
      auditId: audit.id,
      stage: 'finalizing_results',
      message: 'Finalizing developer rankings, comparison report & PDF summary...',
    });

    const ranked = rankSites(completedSites);
    for (const rankedSite of ranked) {
      await auditRepository.updateSite(audit.id, rankedSite.id, { scores: rankedSite.scores });
    }

    const hasPartialTestFailures =
      failedSites.length > 0 ||
      completedSites.some(
        (s) =>
          !s.objectiveMetrics?.desktop?.tested ||
          !s.objectiveMetrics?.mobile?.tested ||
          !s.objectiveMetrics?.desktop?.lighthouse?.tested ||
          !s.objectiveMetrics?.desktop?.axe?.tested
      );
    const finalOutcome = hasPartialTestFailures ? 'partially_completed' : 'completed';

    const withRanks = await auditRepository.getAuditById(audit.id);
    const completedRanked = (withRanks.sites || []).filter((s) => s.status === 'completed');
    const screenshotComparison =
      completedRanked.length >= 2
        ? await compareSitesScreenshotsWithAi(completedRanked).catch(() => null)
        : null;
    const report = buildComparisonReport({
      ...withRanks,
      sites: completedRanked,
      screenshotComparison,
      outcome: finalOutcome,
    });
    await auditRepository.saveComparisonReport(audit.id, report);

    const winnerSite = ranked[0];
    await auditRepository.updateAuditStatus(audit.id, 'completed', {
      winnerSiteId: winnerSite?.id || null,
      errorMessage: failedSites.length > 0 ? `${failedSites.length} site(s) failed during audit.` : null,
    });
    emitProgress({
      auditId: audit.id,
      status: 'completed',
      outcome: finalOutcome,
      stage: 'completed',
      stageLabel: finalOutcome === 'partially_completed' ? 'Partially Completed' : 'Completed',
      message:
        finalOutcome === 'partially_completed'
          ? `Partially completed: ${completedRanked.length} succeeded, ${failedSites.length} failed or had untested checks.`
          : `Audit completed across all ${completedRanked.length} website(s).`,
    });
  } catch (err) {
    await auditRepository
      .updateAuditStatus(auditId, 'failed', { errorMessage: err.message })
      .catch(() => {});
    emitProgress({
      auditId,
      status: 'failed',
      outcome: 'failed',
      stage: 'failed',
      stageLabel: 'Failed',
      message: err.message,
    });
  }
}

