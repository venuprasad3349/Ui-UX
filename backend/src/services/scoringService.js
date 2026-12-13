import { env } from '../config/env.js';

// Independent device scoring weight profiles (each sums to 1.0)
export const DESKTOP_WEIGHTS = {
  visualDesign: 0.2,
  ux: 0.15,
  layout: 0.15,
  responsiveness: 0.05,
  functionality: 0.15,
  accessibility: 0.1,
  performance: 0.15,
  stability: 0.05,
};

export const MOBILE_WEIGHTS = {
  visualDesign: 0.15,
  ux: 0.2,
  layout: 0.1,
  responsiveness: 0.2,
  functionality: 0.15,
  accessibility: 0.1,
  performance: 0.05,
  stability: 0.05,
};

function clampNullable(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return null;
  }
  return Math.round(Math.max(0, Math.min(100, Number(value))));
}

function combineNullable(primary, secondary, primaryWeight = 0.5) {
  if (primary === null && secondary === null) return null;
  if (primary === null) return secondary;
  if (secondary === null) return primary;
  return Math.round(primary * primaryWeight + secondary * (1 - primaryWeight));
}

function scoreSingleDevice(deviceMetrics = {}, deviceAi = {}, weights, deviceLabel) {
  if (!deviceMetrics || deviceMetrics.tested === false) {
    return {
      tested: false,
      score: null,
      visualDesign: null,
      ux: null,
      layout: null,
      responsiveness: null,
      functionality: null,
      accessibility: null,
      performance: null,
      stability: null,
      issues: deviceMetrics?.issues || [`${deviceLabel} audit not tested`],
    };
  }

  const lh = deviceMetrics.lighthouse || {};
  const axe = deviceMetrics.axe || {};
  const resp = deviceMetrics.responsiveness || {};
  const nav = deviceMetrics.navigation || {};
  const layoutObj = deviceMetrics.layout || {};
  const stab = deviceMetrics.stability || {};

  const visualDesign = clampNullable(deviceAi.visualDesignScore);
  const ux = clampNullable(deviceAi.userExperienceScore);

  const layout = combineNullable(
    clampNullable(layoutObj.layoutConsistencyScore),
    clampNullable(deviceAi.layoutConsistencyScore),
    0.45
  );
  const responsiveness = combineNullable(
    clampNullable(resp.responsiveScore),
    clampNullable(deviceAi.responsivenessJudgmentScore),
    0.7
  );
  const functionality = combineNullable(
    clampNullable(nav.navigationScore),
    clampNullable(deviceAi.navigationFunctionalityScore),
    0.55
  );

  // If Lighthouse or axe failed on this device, keep null ("Not Tested") rather than fabricating 0
  const accessibility = axe.tested === false ? null : clampNullable(axe.accessibilityScore);
  const performance = lh.tested === false ? null : clampNullable(lh.performanceScore);
  const stability = clampNullable(stab.stabilityScore);

  const pairs = [
    [visualDesign, weights.visualDesign],
    [ux, weights.ux],
    [layout, weights.layout],
    [responsiveness, weights.responsiveness],
    [functionality, weights.functionality],
    [accessibility, weights.accessibility],
    [performance, weights.performance],
    [stability, weights.stability],
  ];

  // Re-normalize across tested categories only (never substitute fabricated numbers for failed sub-audits)
  let weightedSum = 0;
  let activeWeight = 0;
  for (const [val, w] of pairs) {
    if (typeof val === 'number') {
      weightedSum += val * w;
      activeWeight += w;
    }
  }

  const score = activeWeight > 0 ? Math.round((weightedSum / activeWeight) * 10) / 10 : null;

  return {
    tested: score !== null,
    score,
    visualDesign,
    ux,
    layout,
    responsiveness,
    functionality,
    accessibility,
    performance,
    stability,
    issues: Array.isArray(deviceMetrics.issues) ? deviceMetrics.issues : [],
  };
}

export function computeOverallFromDeviceScores(
  desktopScore,
  mobileScore,
  desktopWeight = env.desktopWeight,
  mobileWeight = env.mobileWeight
) {
  const dw = Number(desktopWeight);
  const mw = Number(mobileWeight);
  const dValid = typeof desktopScore === 'number';
  const mValid = typeof mobileScore === 'number';

  if (!dValid && !mValid) return null;
  if (dValid && !mValid) return Math.round(desktopScore * 10) / 10;
  if (!dValid && mValid) return Math.round(mobileScore * 10) / 10;

  const totalW = dw + mw > 0 ? dw + mw : 1;
  return Math.round(((desktopScore * dw + mobileScore * mw) / totalW) * 10) / 10;
}

export function calculateSiteScores(
  objectiveMetrics = {},
  aiEvaluation = {},
  weightsConfig = {}
) {
  const desktopWeight = Number(weightsConfig.desktopWeight ?? env.desktopWeight ?? 0.4);
  const mobileWeight = Number(weightsConfig.mobileWeight ?? env.mobileWeight ?? 0.6);

  const desktop = scoreSingleDevice(
    objectiveMetrics.desktop,
    aiEvaluation.desktop || {},
    DESKTOP_WEIGHTS,
    'Desktop'
  );
  const mobile = scoreSingleDevice(
    objectiveMetrics.mobile,
    aiEvaluation.mobile || {},
    MOBILE_WEIGHTS,
    'Mobile'
  );

  const overall = computeOverallFromDeviceScores(
    desktop.score,
    mobile.score,
    desktopWeight,
    mobileWeight
  );

  const blendCat = (dVal, mVal) =>
    computeOverallFromDeviceScores(dVal, mVal, desktopWeight, mobileWeight);

  return {
    overall,
    weights: { desktop: desktopWeight, mobile: mobileWeight },
    desktop,
    mobile,
    // Weighted blended category fields for comparison tables & charts
    visualDesign: blendCat(desktop.visualDesign, mobile.visualDesign),
    userExperience: blendCat(desktop.ux, mobile.ux),
    layoutConsistency: blendCat(desktop.layout, mobile.layout),
    responsiveness: blendCat(desktop.responsiveness, mobile.responsiveness),
    navigationFunctionality: blendCat(desktop.functionality, mobile.functionality),
    accessibility: blendCat(desktop.accessibility, mobile.accessibility),
    performance: blendCat(desktop.performance, mobile.performance),
    stability: blendCat(desktop.stability, mobile.stability),
  };
}

export function rankSites(sites = [], weightsConfig = {}) {
  const desktopWeight = Number(weightsConfig.desktopWeight ?? env.desktopWeight ?? 0.4);
  const mobileWeight = Number(weightsConfig.mobileWeight ?? env.mobileWeight ?? 0.6);

  const recomputed = sites.map((site) => {
    const scores = site.scores || {};
    if (scores.desktop && scores.mobile) {
      const overall = computeOverallFromDeviceScores(
        scores.desktop.score,
        scores.mobile.score,
        desktopWeight,
        mobileWeight
      );
      return {
        ...site,
        scores: {
          ...scores,
          overall,
          weights: { desktop: desktopWeight, mobile: mobileWeight },
        },
      };
    }
    return site;
  });

  const sorted = [...recomputed].sort(
    (a, b) => (b?.scores?.overall ?? -1) - (a?.scores?.overall ?? -1)
  );
  return sorted.map((site, idx) => ({
    ...site,
    scores: {
      ...(site.scores || {}),
      rank: idx + 1,
    },
  }));
}
