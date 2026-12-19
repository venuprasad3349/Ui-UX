import { env } from '../config/env.js';

export const PARAMETER_KEYS = [
  'visualDesign',
  'ux',
  'layout',
  'responsiveness',
  'functionality',
  'accessibility',
  'performance',
  'stability',
];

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

export const TABLET_WEIGHTS = {
  visualDesign: 0.2,
  ux: 0.15,
  layout: 0.15,
  responsiveness: 0.15,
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

export function resolveDeviceWeights(defaultWeights, evaluationConfig = {}) {
  const enabledList =
    Array.isArray(evaluationConfig.enabledParameters) && evaluationConfig.enabledParameters.length > 0
      ? evaluationConfig.enabledParameters
      : PARAMETER_KEYS;
  const enabledSet = new Set(enabledList);
  const customWeights = evaluationConfig.parameterWeights || null;

  const active = {};
  let sum = 0;
  for (const key of PARAMETER_KEYS) {
    if (!enabledSet.has(key)) {
      active[key] = 0;
      continue;
    }
    const raw =
      customWeights && customWeights[key] !== undefined
        ? Math.max(0, Number(customWeights[key]))
        : defaultWeights[key];
    active[key] = raw;
    sum += raw;
  }

  if (sum <= 0) {
    const equalW = 1 / Math.max(1, enabledSet.size);
    for (const key of PARAMETER_KEYS) {
      active[key] = enabledSet.has(key) ? equalW : 0;
    }
    return { weights: active, enabledParameters: [...enabledSet] };
  }

  for (const key of PARAMETER_KEYS) {
    active[key] = active[key] / sum;
  }

  return { weights: active, enabledParameters: [...enabledSet] };
}

function scoreSingleDevice(deviceMetrics = {}, deviceAi = {}, defaultWeights, deviceLabel, evaluationConfig = {}) {
  const { weights, enabledParameters } = resolveDeviceWeights(defaultWeights, evaluationConfig);
  const enabledSet = new Set(enabledParameters);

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

  const isActive = (key) => enabledSet.has(key) && (weights[key] || 0) > 0;

  const visualDesign = isActive('visualDesign') ? clampNullable(deviceAi.visualDesignScore) : null;
  const ux = isActive('ux') ? clampNullable(deviceAi.userExperienceScore) : null;

  const layout = isActive('layout')
    ? combineNullable(
        clampNullable(layoutObj.layoutConsistencyScore),
        clampNullable(deviceAi.layoutConsistencyScore),
        0.45
      )
    : null;
  const responsiveness = isActive('responsiveness')
    ? combineNullable(
        clampNullable(resp.responsiveScore),
        clampNullable(deviceAi.responsivenessJudgmentScore),
        0.7
      )
    : null;
  const functionality = isActive('functionality')
    ? combineNullable(
        clampNullable(nav.navigationScore),
        clampNullable(deviceAi.navigationFunctionalityScore),
        0.55
      )
    : null;

  const accessibility = !isActive('accessibility') || axe.tested === false
    ? null
    : clampNullable(axe.accessibilityScore);
  const performance = !isActive('performance') || lh.tested === false
    ? null
    : clampNullable(lh.performanceScore);
  const stability = isActive('stability') ? clampNullable(stab.stabilityScore) : null;

  const rawMap = {
    visualDesign,
    ux,
    layout,
    responsiveness,
    functionality,
    accessibility,
    performance,
    stability,
  };

  let weightedSum = 0;
  let activeWeight = 0;
  for (const key of enabledParameters) {
    const val = rawMap[key];
    const w = weights[key] || 0;
    if (typeof val === 'number' && w > 0) {
      weightedSum += val * w;
      activeWeight += w;
    }
  }

  const score = activeWeight > 0 ? Math.round((weightedSum / activeWeight) * 10) / 10 : null;

  return {
    tested: score !== null,
    score,
    ...rawMap,
    issues: Array.isArray(deviceMetrics.issues) ? deviceMetrics.issues : [],
  };
}

export function computeOverallFromDeviceScores(
  desktopScore,
  mobileScore,
  desktopWeight = env.desktopWeight,
  mobileWeight = env.mobileWeight,
  tabletScore = null,
  tabletWeight = 0
) {
  const entries = [
    { score: desktopScore, weight: Number(desktopWeight || 0) },
    { score: mobileScore, weight: Number(mobileWeight || 0) },
    { score: tabletScore, weight: Number(tabletWeight || 0) },
  ].filter((e) => typeof e.score === 'number' && !Number.isNaN(e.score));

  if (entries.length === 0) return null;

  const activeWeighted = entries.filter((e) => e.weight > 0);
  if (activeWeighted.length === 0) {
    // Fallback mean if all active weights are 0
    const avg = entries.reduce((sum, e) => sum + e.score, 0) / entries.length;
    return Math.round(avg * 10) / 10;
  }

  const totalW = activeWeighted.reduce((sum, e) => sum + e.weight, 0);
  const sumScore = activeWeighted.reduce((sum, e) => sum + e.score * e.weight, 0);
  return Math.round((sumScore / totalW) * 10) / 10;
}

export function calculateSiteScores(
  objectiveMetrics = {},
  aiEvaluation = {},
  weightsConfig = {}
) {
  const desktopWeight = Number(weightsConfig.desktopWeight ?? env.desktopWeight ?? 0.4);
  const mobileWeight = Number(weightsConfig.mobileWeight ?? env.mobileWeight ?? 0.6);
  const tabletWeight = Number(weightsConfig.tabletWeight ?? 0);

  const enabledParameters =
    Array.isArray(weightsConfig.enabledParameters) && weightsConfig.enabledParameters.length > 0
      ? weightsConfig.enabledParameters
      : PARAMETER_KEYS;

  const normalizedConfig = {
    enabledParameters,
    parameterWeights: weightsConfig.parameterWeights || null,
    desktopWeight,
    mobileWeight,
    tabletWeight,
  };

  const desktop = scoreSingleDevice(
    objectiveMetrics.desktop,
    aiEvaluation.desktop || {},
    DESKTOP_WEIGHTS,
    'Desktop',
    normalizedConfig
  );
  const mobile = scoreSingleDevice(
    objectiveMetrics.mobile,
    aiEvaluation.mobile || {},
    MOBILE_WEIGHTS,
    'Mobile',
    normalizedConfig
  );
  const tablet = scoreSingleDevice(
    objectiveMetrics.tablet,
    aiEvaluation.tablet || {},
    TABLET_WEIGHTS,
    'Tablet',
    normalizedConfig
  );

  const overall = computeOverallFromDeviceScores(
    desktop.score,
    mobile.score,
    desktopWeight,
    mobileWeight,
    tablet.score,
    tabletWeight
  );

  const blendCat = (dVal, mVal, tVal) =>
    computeOverallFromDeviceScores(dVal, mVal, desktopWeight, mobileWeight, tVal, tabletWeight);

  return {
    overall,
    weights: { desktop: desktopWeight, mobile: mobileWeight, tablet: tabletWeight },
    config: normalizedConfig,
    desktop,
    mobile,
    tablet,
    visualDesign: blendCat(desktop.visualDesign, mobile.visualDesign, tablet.visualDesign),
    userExperience: blendCat(desktop.ux, mobile.ux, tablet.ux),
    layoutConsistency: blendCat(desktop.layout, mobile.layout, tablet.layout),
    responsiveness: blendCat(desktop.responsiveness, mobile.responsiveness, tablet.responsiveness),
    navigationFunctionality: blendCat(desktop.functionality, mobile.functionality, tablet.functionality),
    accessibility: blendCat(desktop.accessibility, mobile.accessibility, tablet.accessibility),
    performance: blendCat(desktop.performance, mobile.performance, tablet.performance),
    stability: blendCat(desktop.stability, mobile.stability, tablet.stability),
  };
}

export function rankSites(sites = [], weightsConfig = {}) {
  const desktopWeight = Number(weightsConfig.desktopWeight ?? env.desktopWeight ?? 0.4);
  const mobileWeight = Number(weightsConfig.mobileWeight ?? env.mobileWeight ?? 0.6);
  const tabletWeight = Number(weightsConfig.tabletWeight ?? 0);

  const recomputed = sites.map((site) => {
    const scores = site.scores || {};
    if (scores.desktop && scores.mobile) {
      const dw = weightsConfig.desktopWeight !== undefined ? desktopWeight : (scores.weights?.desktop ?? desktopWeight);
      const mw = weightsConfig.mobileWeight !== undefined ? mobileWeight : (scores.weights?.mobile ?? mobileWeight);
      const tw = weightsConfig.tabletWeight !== undefined ? tabletWeight : (scores.weights?.tablet ?? tabletWeight);
      const overall = computeOverallFromDeviceScores(
        scores.desktop.score,
        scores.mobile.score,
        dw,
        mw,
        scores.tablet?.score ?? null,
        tw
      );
      return {
        ...site,
        scores: {
          ...scores,
          overall,
          weights: { desktop: dw, mobile: mw, tablet: tw },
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
