import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateSiteScores, rankSites } from '../src/services/scoringService.js';
import { validateUrlSyntax, isPrivateOrBlockedIp } from '../src/security/urlGuard.js';

test('calculateSiteScores computes independent Desktop and Mobile scores and 0.4D + 0.6M overall', () => {
  const objective = {
    desktop: {
      tested: true,
      lighthouse: { tested: true, performanceScore: 93 },
      axe: { tested: true, accessibilityScore: 89 },
      responsiveness: { responsiveScore: 90 },
      layout: { layoutConsistencyScore: 90 },
      navigation: { navigationScore: 90 },
      stability: { stabilityScore: 95 },
    },
    mobile: {
      tested: true,
      lighthouse: { tested: true, performanceScore: 75 },
      axe: { tested: true, accessibilityScore: 82 },
      responsiveness: { responsiveScore: 50 },
      layout: { layoutConsistencyScore: 60 },
      navigation: { navigationScore: 65 },
      stability: { stabilityScore: 88 },
      issues: ['Horizontal overflow', 'Small touch targets'],
    },
  };
  const ai = {
    desktop: {
      visualDesignScore: 95,
      userExperienceScore: 90,
      layoutConsistencyScore: 90,
      responsivenessJudgmentScore: 90,
      navigationFunctionalityScore: 90,
    },
    mobile: {
      visualDesignScore: 70,
      userExperienceScore: 55,
      layoutConsistencyScore: 60,
      responsivenessJudgmentScore: 50,
      navigationFunctionalityScore: 65,
    },
  };

  const result = calculateSiteScores(objective, ai);
  assert.notEqual(result.desktop.score, result.mobile.score);
  assert.equal(result.desktop.tested, true);
  assert.equal(result.mobile.tested, true);
  const expectedOverall = Math.round((result.desktop.score * 0.4 + result.mobile.score * 0.6) * 10) / 10;
  assert.equal(result.overall, expectedOverall);
  assert.deepEqual(result.mobile.issues, ['Horizontal overflow', 'Small touch targets']);

  // Verify failed mobile audit returns tested: false and null score (never copies desktop)
  const failedMobile = calculateSiteScores(
    { desktop: objective.desktop, mobile: { tested: false, issues: ['Mobile navigation timeout'] } },
    { desktop: ai.desktop, mobile: {} }
  );
  assert.equal(failedMobile.mobile.tested, false);
  assert.equal(failedMobile.mobile.score, null);

  // Verify 5-of-8 custom enabled parameters + custom weights
  const fiveParamResult = calculateSiteScores(objective, ai, {
    enabledParameters: ['visualDesign', 'ux', 'responsiveness', 'accessibility', 'performance'],
    parameterWeights: { visualDesign: 25, ux: 25, responsiveness: 20, accessibility: 15, performance: 15 },
    desktopWeight: 0.4,
    mobileWeight: 0.6,
  });
  assert.equal(fiveParamResult.desktop.layout, null);
  assert.equal(fiveParamResult.desktop.functionality, null);
  assert.equal(fiveParamResult.desktop.stability, null);
  assert.equal(typeof fiveParamResult.desktop.score, 'number');
  assert.equal(typeof fiveParamResult.mobile.score, 'number');
});

test('rankSites sorts descending by overall score and assigns rank 1..N', () => {
  const ranked = rankSites([
    { slot: 'A', scores: { overall: 72 } },
    { slot: 'B', scores: { overall: 91.5 } },
    { slot: 'C', scores: { overall: 84 } },
  ]);
  assert.deepEqual(
    ranked.map((s) => [s.slot, s.scores.rank]),
    [
      ['B', 1],
      ['C', 2],
      ['A', 3],
    ]
  );
});

test('urlGuard blocks localhost, private IPs, and non-HTTP schemes', () => {
  assert.equal(isPrivateOrBlockedIp('127.0.0.1'), true);
  assert.equal(isPrivateOrBlockedIp('10.0.0.5'), true);
  assert.equal(isPrivateOrBlockedIp('192.168.1.10'), true);
  assert.equal(isPrivateOrBlockedIp('169.254.169.254'), true);
  assert.equal(isPrivateOrBlockedIp('8.8.8.8'), false);

  assert.throws(() => validateUrlSyntax('http://localhost:3000'), /Blocked/);
  assert.throws(() => validateUrlSyntax('http://192.168.0.1'), /Blocked/);
  assert.throws(() => validateUrlSyntax('file:///etc/passwd'), /Blocked/);
  assert.equal(validateUrlSyntax('https://example.com').hostname, 'example.com');
});

