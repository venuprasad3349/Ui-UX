const CATEGORIES = [
  { key: 'visualDesign', label: 'Visual Design & Creativity' },
  { key: 'userExperience', label: 'User Experience (UX)' },
  { key: 'layoutConsistency', label: 'Layout & Consistency' },
  { key: 'responsiveness', label: 'Responsive Design' },
  { key: 'navigationFunctionality', label: 'Navigation & Functionality' },
  { key: 'accessibility', label: 'Accessibility' },
  { key: 'performance', label: 'Performance & Loading Speed' },
  { key: 'stability', label: 'Technical Stability' },
];

function topSiteFor(sites, key) {
  return [...sites].sort((a, b) => (b?.scores?.[key] ?? -1) - (a?.scores?.[key] ?? -1))[0];
}

export function buildComparisonReport(audit) {
  const sites = audit.sites || [];
  const ranked = [...sites].sort((a, b) => (b?.scores?.overall ?? -1) - (a?.scores?.overall ?? -1));
  const winner = ranked[0];
  const runnerUp = ranked[1];
  const lowest = ranked[ranked.length - 1];

  const categoryWinners = {};
  for (const cat of CATEGORIES) {
    const best = topSiteFor(sites, cat.key);
    if (best) {
      categoryWinners[cat.key] = {
        slot: best.slot,
        developer: best.developerLabel,
        score: best.scores?.[cat.key] ?? null,
      };
    }
  }

  const margin =
    winner && runnerUp && typeof winner.scores?.overall === 'number' && typeof runnerUp.scores?.overall === 'number'
      ? Math.round((winner.scores.overall - runnerUp.scores.overall) * 10) / 10
      : 0;

  const winnerReasons = [];
  if (winner) {
    const dScore = winner.scores?.desktop?.score;
    const mScore = winner.scores?.mobile?.score;
    winnerReasons.push(
      `Achieved the highest combined score (${winner.scores?.overall ?? 'Not Tested'}/100 — Desktop ${dScore ?? 'Not Tested'}/100, Mobile ${mScore ?? 'Not Tested'}/100)${
        runnerUp ? `, ahead of ${runnerUp.developerLabel} by +${margin} points.` : '.'
      }`
    );
    if (winner.aiEvaluation?.desktop?.visualDesignSummary) {
      winnerReasons.push(`Desktop Visual & UX: ${winner.aiEvaluation.desktop.visualDesignSummary}`);
    }
    if (winner.aiEvaluation?.mobile?.uxSummary) {
      winnerReasons.push(`Mobile UX & Responsiveness: ${winner.aiEvaluation.mobile.uxSummary}`);
    }
    const dLh = winner.objectiveMetrics?.desktop?.lighthouse;
    const mLh = winner.objectiveMetrics?.mobile?.lighthouse;
    if (dLh || mLh) {
      winnerReasons.push(
        `Performance: Desktop ${dLh?.performanceScore ?? 'Not Tested'}/100 (LCP ${dLh?.lcpMs ?? '—'}ms) | Mobile ${mLh?.performanceScore ?? 'Not Tested'}/100 (LCP ${mLh?.lcpMs ?? '—'}ms).`
      );
    }
  }

  const technicalIssues = sites.map((s) => {
    const dStab = s.objectiveMetrics?.desktop?.stability || {};
    const mStab = s.objectiveMetrics?.mobile?.stability || {};
    const dResp = s.objectiveMetrics?.desktop?.responsiveness || {};
    const mResp = s.objectiveMetrics?.mobile?.responsiveness || {};
    const dAxe = s.objectiveMetrics?.desktop?.axe || {};
    const mAxe = s.objectiveMetrics?.mobile?.axe || {};
    return {
      slot: s.slot,
      developerLabel: s.developerLabel,
      desktop: {
        jsErrors: dStab.jsErrors ?? 0,
        brokenImages: dStab.brokenImages ?? 0,
        failedRequests: dStab.failedRequests ?? 0,
        brokenLinks: dStab.brokenLinks ?? 0,
        overflowPx: dResp.desktopOverflowPx ?? 0,
        axeViolations: dAxe.violationsCount ?? 0,
        issues: s.scores?.desktop?.issues || [],
      },
      mobile: {
        jsErrors: mStab.jsErrors ?? 0,
        brokenImages: mStab.brokenImages ?? 0,
        failedRequests: mStab.failedRequests ?? 0,
        brokenLinks: mStab.brokenLinks ?? 0,
        overflowPx: mResp.mobileOverflowPx ?? 0,
        smallMobileOverflowPx: mResp.smallMobileOverflowPx ?? 0,
        axeViolations: mAxe.violationsCount ?? 0,
        issues: s.scores?.mobile?.issues || [],
      },
      // Legacy summary counts
      jsErrors: (dStab.jsErrors ?? 0) + (mStab.jsErrors ?? 0),
      brokenImages: (dStab.brokenImages ?? 0) + (mStab.brokenImages ?? 0),
      failedRequests: (dStab.failedRequests ?? 0) + (mStab.failedRequests ?? 0),
      brokenLinks: (dStab.brokenLinks ?? 0) + (mStab.brokenLinks ?? 0),
      mobileOverflowPx: mResp.mobileOverflowPx ?? 0,
      axeViolations: (dAxe.violationsCount ?? 0) + (mAxe.violationsCount ?? 0),
    };
  });

  const recommendations = ranked.map((s) => ({
    slot: s.slot,
    developerLabel: s.developerLabel,
    desktopImprovements: s.aiEvaluation?.desktop?.improvements || [],
    mobileImprovements: s.aiEvaluation?.mobile?.improvements || [],
    improvements: s.aiEvaluation?.improvements || [],
    structuredRecommendations: s.aiEvaluation?.structuredRecommendations || [],
  }));

  const uxJourneySummary = ranked.map((s) => ({
    slot: s.slot,
    developerLabel: s.developerLabel,
    completionRate: s.objectiveMetrics?.uxJourneys?.overallCompletionRate ?? null,
    desktopRate: s.objectiveMetrics?.uxJourneys?.desktop?.taskCompletionRate ?? null,
    mobileRate: s.objectiveMetrics?.uxJourneys?.mobile?.taskCompletionRate ?? null,
  }));

  const designDnaSummary = ranked.map((s) => ({
    slot: s.slot,
    developerLabel: s.developerLabel,
    consistencyScore: s.objectiveMetrics?.designDna?.consistencyScore ?? null,
    primaryColor: s.objectiveMetrics?.designDna?.primaryColor || null,
    summary: s.objectiveMetrics?.designDna?.summary || null,
  }));

  const bugCountsBySeverity = ranked.reduce(
    (acc, s) => {
      const sev = s.objectiveMetrics?.bugReport?.bySeverity || {};
      acc.Critical += sev.Critical || 0;
      acc.High += sev.High || 0;
      acc.Medium += sev.Medium || 0;
      acc.Low += sev.Low || 0;
      acc.total += s.objectiveMetrics?.bugReport?.total || 0;
      return acc;
    },
    { total: 0, Critical: 0, High: 0, Medium: 0, Low: 0 }
  );

  const bestVisual = categoryWinners.visualDesign;
  const bestUx = categoryWinners.userExperience;
  const bestLayout = categoryWinners.layoutConsistency;
  const bestResp = categoryWinners.responsiveness;
  const bestNav = categoryWinners.navigationFunctionality;

  return {
    outcome: audit.outcome || 'completed',
    winnerSlot: winner?.slot || null,
    winnerDeveloper: winner?.developerLabel || null,
    winnerReasons,
    ranking: ranked.map((s, idx) => ({
      rank: idx + 1,
      slot: s.slot,
      developerLabel: s.developerLabel,
      url: s.url,
      overall: s.scores?.overall ?? null,
      desktopScore: s.scores?.desktop?.score ?? null,
      mobileScore: s.scores?.mobile?.score ?? null,
      tabletScore: s.scores?.tablet?.score ?? null,
      scores: s.scores || {},
    })),
    categoryWinners,
    aiSummary: {
      bestVisualDesign: bestVisual ? `${bestVisual.developer} (${bestVisual.score ?? 'Not Tested'}/100)` : '—',
      bestUx: bestUx ? `${bestUx.developer} (${bestUx.score ?? 'Not Tested'}/100)` : '—',
      bestLayoutConsistency: bestLayout ? `${bestLayout.developer} (${bestLayout.score ?? 'Not Tested'}/100)` : '—',
      bestMobileResponsiveness: bestResp ? `${bestResp.developer} (${bestResp.score ?? 'Not Tested'}/100)` : '—',
      bestNavigation: bestNav ? `${bestNav.developer} (${bestNav.score ?? 'Not Tested'}/100)` : '—',
      cleanestLayout: winner ? `${winner.developerLabel} — Desktop ${winner.scores?.desktop?.layout ?? '—'}/100, Mobile ${winner.scores?.mobile?.layout ?? '—'}/100` : '—',
      bestVisualHierarchy: bestVisual ? `${bestVisual.developer} (${bestVisual.score ?? 'Not Tested'}/100)` : '—',
      needsMostImprovement:
        sites.length <= 1
          ? lowest?.aiEvaluation?.weaknesses?.[0] || 'Single-site audit — see device breakdowns below'
          : lowest
          ? `${lowest.developerLabel} (${lowest.scores?.overall ?? 'Not Tested'}/100)`
          : '—',
    },
    technicalIssues,
    recommendations,
    uxJourneySummary,
    designDnaSummary,
    bugCountsBySeverity,
    screenshotComparison: audit.screenshotComparison || audit.report?.screenshotComparison || null,
    finalRecommendation: winner
      ? sites.length === 1
        ? `Standalone Desktop & Mobile audit completed for ${winner.developerLabel} (Overall ${winner.scores?.overall ?? 'Not Tested'}/100 | Desktop ${winner.scores?.desktop?.score ?? 'Not Tested'} | Mobile ${winner.scores?.mobile?.score ?? 'Not Tested'}).`
        : `Select ${winner.developerLabel} (Website ${winner.slot}) as the top performer (${winner.scores?.overall ?? 'Not Tested'}/100 — Desktop ${winner.scores?.desktop?.score ?? 'Not Tested'}, Mobile ${winner.scores?.mobile?.score ?? 'Not Tested'}).`
      : 'Run website analysis to produce a final recommendation.',
    generatedAt: new Date().toISOString(),
  };
}
