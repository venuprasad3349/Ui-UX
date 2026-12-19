import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { calculateSiteScores } from '../src/services/scoringService.js';
import { buildStructuredBugs } from '../src/services/bugHunterService.js';
import {
  evaluateSiteWithVisionAi,
  compareSitesScreenshotsWithAi,
  generateSectionRedesignConcept,
} from '../src/services/visionAiService.js';
import { WCAG_AUTOMATED_DISCLAIMER } from '../src/services/keyboardA11yService.js';
import {
  initAuditProgress,
  applyProgressEvent,
  getAuditProgress,
} from '../src/services/progressService.js';

function startTestServer() {
  const app = createApp();
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

test('calculateSiteScores supports independent Tablet scoring and respects untested viewports', () => {
  const objective = {
    desktop: {
      tested: true,
      lighthouse: { tested: true, performanceScore: 90 },
      axe: { tested: true, accessibilityScore: 92 },
      responsiveness: { responsiveScore: 95 },
      layout: { layoutConsistencyScore: 90 },
      navigation: { navigationScore: 90 },
      stability: { stabilityScore: 100 },
    },
    tablet: {
      tested: true,
      lighthouse: { tested: true, performanceScore: 84 },
      axe: { tested: true, accessibilityScore: 88 },
      responsiveness: { responsiveScore: 76 },
      layout: { layoutConsistencyScore: 78 },
      navigation: { navigationScore: 80 },
      stability: { stabilityScore: 95 },
      issues: ['Tablet nav wrapping'],
    },
    mobile: {
      tested: true,
      lighthouse: { tested: true, performanceScore: 72 },
      axe: { tested: true, accessibilityScore: 80 },
      responsiveness: { responsiveScore: 60 },
      layout: { layoutConsistencyScore: 68 },
      navigation: { navigationScore: 65 },
      stability: { stabilityScore: 90 },
    },
  };
  const ai = {
    desktop: { visualDesignScore: 90, userExperienceScore: 88, layoutConsistencyScore: 90, responsivenessJudgmentScore: 92, navigationFunctionalityScore: 90 },
    tablet: { visualDesignScore: 80, userExperienceScore: 76, layoutConsistencyScore: 78, responsivenessJudgmentScore: 74, navigationFunctionalityScore: 78 },
    mobile: { visualDesignScore: 68, userExperienceScore: 62, layoutConsistencyScore: 66, responsivenessJudgmentScore: 58, navigationFunctionalityScore: 64 },
  };

  const withTabletWeight = calculateSiteScores(objective, ai, {
    desktopWeight: 0.35,
    mobileWeight: 0.5,
    tabletWeight: 0.15,
  });
  assert.equal(withTabletWeight.tablet.tested, true);
  assert.notEqual(withTabletWeight.tablet.score, withTabletWeight.desktop.score);
  assert.notEqual(withTabletWeight.tablet.score, withTabletWeight.mobile.score);

  const expected =
    Math.round(
      (withTabletWeight.desktop.score * 0.35 +
        withTabletWeight.mobile.score * 0.5 +
        withTabletWeight.tablet.score * 0.15) *
      10
    ) / 10;
  assert.equal(withTabletWeight.overall, expected);

  // When tablet is untested, score must be null (never copied from desktop)
  const noTablet = calculateSiteScores({ desktop: objective.desktop, mobile: objective.mobile, tablet: { tested: false } }, ai);
  assert.equal(noTablet.tablet.tested, false);
  assert.equal(noTablet.tablet.score, null);
});

test('buildStructuredBugs classifies severities and preserves concrete evidence across 5 viewports', () => {
  const report = buildStructuredBugs({
    site: { slot: 'A', url: 'https://example.com' },
    desktop: {
      stability: { jsErrors: 3, brokenImages: 2, brokenImageUrls: ['https://example.com/missing.png'], consoleErrorSamples: ['TypeError: x'] },
      lighthouse: { cls: 0.28 },
      axe: { contrastIssues: 2 },
    },
    mobile: {
      responsiveness: { mobileOverflowPx: 42 },
      navigation: { smallTouchTargets: 6 },
    },
    viewports: {
      laptop: { overflowPx: 12 },
      tablet: { overflowPx: 0, overlappingComponents: 2 },
      smallMobile: { overflowPx: 50 },
    },
    uxJourneys: {
      desktop: { nonFunctionalButtons: [{ label: 'Submit CTA', viewport: 'desktop', reason: 'No DOM change' }], formValidationIssues: [] },
      mobile: { brokenLinks: [{ text: 'Dead Link', href: '#', reason: 'Placeholder href' }], formValidationIssues: [{ viewport: 'mobile', issue: 'Input missing label' }] },
    },
  });

  assert.ok(report.total >= 7);
  assert.ok(report.bySeverity.High >= 4);
  assert.ok(report.bugs.some((b) => b.category === 'Broken Image' && b.evidence.includes('missing.png')));
  assert.ok(report.bugs.some((b) => b.category === 'Non-Functional Button' && b.title.includes('Submit CTA')));
  assert.ok(report.bugs.some((b) => b.viewport === 'smallMobile' && b.category === 'Overflow'));
});

test('Vision AI service produces visualRegions, structuredRecommendations, screenshotComparison, and Redesign concept fallback', async () => {
  const prevGemini = env.geminiApiKey;
  const prevOpenAi = env.openaiApiKey;
  env.geminiApiKey = '';
  env.openaiApiKey = '';

  try {
    const mockSite = {
      slot: 'A',
      developerLabel: 'Dev A',
      url: 'https://example.com',
      screenshots: { desktopUrl: '/uploads/a.png', mobileUrl: '/uploads/m.png', tabletUrl: '/uploads/t.png' },
    };
    const mockMetrics = {
      desktop: {
        tested: true,
        lighthouse: { tested: true, performanceScore: 80, lcpMs: 2800 },
        axe: { tested: true, accessibilityScore: 84, contrastIssues: 2 },
        layout: { layoutConsistencyScore: 76, poorVisualHierarchy: true },
        responsiveness: { responsiveScore: 95, desktopOverflowPx: 0 },
        navigation: { navigationScore: 88, navLinksCount: 4, interactiveControlsCount: 8, hasNavLandmark: true },
        stability: { stabilityScore: 96, jsErrors: 0 },
        keyboard: { tested: true, focusVisibilityRate: 60 },
      },
      mobile: {
        tested: true,
        lighthouse: { tested: true, performanceScore: 65, lcpMs: 3600 },
        axe: { tested: true, accessibilityScore: 80, contrastIssues: 1 },
        layout: { layoutConsistencyScore: 70, smallFontCount: 2, overlappingComponents: 0 },
        responsiveness: { responsiveScore: 72, mobileOverflowPx: 18, smallMobileOverflowPx: 22 },
        navigation: { navigationScore: 70, smallTouchTargets: 4, hasNavLandmark: true },
        stability: { stabilityScore: 95, jsErrors: 0 },
      },
      tablet: {
        tested: true,
        responsiveness: { responsiveScore: 85, tabletOverflowPx: 0 },
        layout: { layoutConsistencyScore: 82 },
        navigation: { navigationScore: 86, hasNavLandmark: true },
        stability: { stabilityScore: 96, jsErrors: 0 },
        axe: { tested: true, accessibilityScore: 88 },
        lighthouse: { tested: true, performanceScore: 78 },
      },
      designDna: {
        tested: true,
        primaryColor: '#0071e3',
        consistencyScore: 78,
        inconsistencies: ['Weak heading hierarchy'],
        summary: '1 token consistency issue(s)',
        typography: { fontFamilies: [{ value: 'Inter', count: 10 }], h1ToBodyRatio: 1.2 },
        spacing: { gridAdherencePct: 80 },
      },
      uxJourneys: { overallCompletionRate: 75, desktop: { nonFunctionalButtons: [] } },
      visualHotspots: {
        desktop: [{ label: 'Weak H1 contrast', category: 'Typography', severity: 'High', xPct: 10, yPct: 15, widthPct: 50, heightPct: 12 }],
        mobile: [],
      },
    };

    const aiEval = await evaluateSiteWithVisionAi(mockSite, mockMetrics);
    assert.ok(Array.isArray(aiEval.visualRegions) && aiEval.visualRegions.length >= 1);
    assert.ok(Array.isArray(aiEval.structuredRecommendations) && aiEval.structuredRecommendations.length >= 3);
    assert.equal(aiEval.tablet.tested, true);

    const comp = await compareSitesScreenshotsWithAi([
      { ...mockSite, status: 'completed', objectiveMetrics: mockMetrics, aiEvaluation: aiEval, scores: { overall: 78, desktop: { score: 82 }, mobile: { score: 75 }, tablet: { score: 80 }, visualDesign: 78, userExperience: 76 } },
      { ...mockSite, slot: 'B', developerLabel: 'Dev B', url: 'https://example.org', status: 'completed', objectiveMetrics: mockMetrics, aiEvaluation: aiEval, scores: { overall: 71, desktop: { score: 74 }, mobile: { score: 69 }, tablet: { score: 72 }, visualDesign: 70, userExperience: 70 } },
    ]);
    assert.equal(comp.comparedCount, 2);
    assert.ok(comp.majorDifferences.length >= 2);

    const concept = await generateSectionRedesignConcept({ ...mockSite, objectiveMetrics: mockMetrics, aiEvaluation: aiEval }, { section: 'Hero & Above-the-Fold', viewport: 'desktop' });
    assert.equal(concept.isConceptOnly, true);
    assert.ok(!concept.redesignedHtml.toLowerCase().includes('<script'));
    assert.match(concept.disclaimer, /not automatically deployed/i);
    assert.match(WCAG_AUTOMATED_DISCLAIMER, /30–57%/);
  } finally {
    env.geminiApiKey = prevGemini;
    env.openaiApiKey = prevOpenAi;
  }
});

test('API endpoints for leaderboard, screenshot-comparison, and redesign preview', async () => {
  const prevSupabaseUrl = env.supabaseUrl;
  const prevDatabaseUrl = env.databaseUrl;
  const prevLocalDbFile = env.localDbFile;
  const tempDbFile = path.join(os.tmpdir(), `designrank-adv-${Date.now()}.json`);
  env.supabaseUrl = '';
  env.databaseUrl = '';
  env.localDbFile = tempDbFile;

  const { server, baseUrl } = await startTestServer();
  try {
    const createRes = await fetch(`${baseUrl}/api/audits`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'API Redesign & Leaderboard Test',
        sites: [
          { slot: 'A', developerLabel: 'Dev Alpha', url: 'https://example.com' },
          { slot: 'B', developerLabel: 'Dev Beta', url: 'https://example.org' },
        ],
      }),
    });
    assert.equal(createRes.status, 201);
    const { audit } = await createRes.json();

    const lbRes = await fetch(`${baseUrl}/api/audits/leaderboard`);
    assert.equal(lbRes.status, 200);
    const lbJson = await lbRes.json();
    assert.ok(Array.isArray(lbJson.leaderboard));

    const scRes = await fetch(`${baseUrl}/api/audits/${audit.id}/screenshot-comparison`, { method: 'POST' });
    assert.equal(scRes.status, 200);
    const scJson = await scRes.json();
    assert.equal(scJson.auditId, audit.id);

    const rdRes = await fetch(`${baseUrl}/api/audits/${audit.id}/sites/A/redesign`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ section: 'Hero & Above-the-Fold', viewport: 'desktop' }),
    });
    assert.equal(rdRes.status, 201);
    const rdJson = await rdRes.json();
    assert.equal(rdJson.concept.isConceptOnly, true);

    // Verify /progress and SSE /events stream
    const progRes = await fetch(`${baseUrl}/api/audits/${audit.id}/progress`);
    assert.equal(progRes.status, 200);
    const progJson = await progRes.json();
    assert.equal(progJson.progress.auditId, audit.id);

    const sseController = new AbortController();
    const sseRes = await fetch(`${baseUrl}/api/audits/${audit.id}/events`, {
      signal: sseController.signal,
    });
    assert.equal(sseRes.status, 200);
    assert.match(sseRes.headers.get('content-type') || '', /text\/event-stream/);
    const reader = sseRes.body.getReader();
    const { value } = await reader.read();
    const chunkText = Buffer.from(value).toString('utf8');
    assert.match(chunkText, /event: progress/);
    sseController.abort();

    // Missing audit returns 404 for retry-failed
    const missingRetry = await fetch(`${baseUrl}/api/audits/non-existent-id/retry-failed`, { method: 'POST' });
    assert.equal(missingRetry.status, 404);
  } finally {
    env.supabaseUrl = prevSupabaseUrl;
    env.databaseUrl = prevDatabaseUrl;
    env.localDbFile = prevLocalDbFile;
    server.close();
    await fs.rm(tempDbFile, { force: true }).catch(() => { });
  }
});

test('progressService never reports 100% until completed and handles partially_completed + historical ETA', () => {
  const initial = initAuditProgress({
    id: 'prog-test-1',
    sites: [
      { slot: 'A', developerLabel: 'Dev A', url: 'https://example.com' },
      { slot: 'B', developerLabel: 'Dev B', url: 'https://example.org' },
    ],
  });
  assert.equal(initial.progressPercent, 2);
  assert.equal(initial.estimatedRemainingMs, null);

  const mid = applyProgressEvent({
    auditId: 'prog-test-1',
    slot: 'A',
    stage: 'ai_visual_analysis',
    message: 'Running AI visual checks',
  });
  assert.ok(mid.progressPercent < 100 && mid.progressPercent >= 2);

  const partial = applyProgressEvent({
    auditId: 'prog-test-1',
    slot: 'A',
    siteStatus: 'completed',
    stage: 'completed',
    siteDurationMs: 12000,
    outcome: 'partially_completed',
    status: 'completed',
  });
  assert.equal(partial.progressPercent, 100);
  assert.equal(partial.outcome, 'partially_completed');

  const reconstructed = getAuditProgress('missing-in-mem', {
    id: 'missing-in-mem',
    status: 'completed',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    sites: [
      { slot: 'A', status: 'completed', url: 'https://example.com', objectiveMetrics: { desktop: { tested: true, lighthouse: { tested: true }, axe: { tested: true } }, mobile: { tested: true } } },
      { slot: 'B', status: 'failed', url: 'https://example.org', errorMessage: 'Timeout' },
    ],
  });
  assert.equal(reconstructed.outcome, 'partially_completed');
  assert.equal(reconstructed.completedCount, 1);
  assert.equal(reconstructed.failedCount, 1);
});
