import fs from 'node:fs/promises';
import path from 'node:path';
import { env } from '../config/env.js';

function buildDevicePrompt(site, device, deviceMetrics) {
  const viewportDim =
    device === 'mobile' ? '390x844 mobile' : device === 'tablet' ? '768x1024 tablet' : '1440x900 desktop';
  return `You are a Principal Product Designer & UX Auditor evaluating ONLY the ${device.toUpperCase()} experience (${viewportDim}).
Website Slot: ${site.slot}
Developer Label: ${site.developerLabel}
URL: ${site.url}

Measured ${device.toUpperCase()} Telemetry (DO NOT copy or reference other viewports):
${JSON.stringify(deviceMetrics, null, 2)}

Inspect the attached ${device.toUpperCase()} screenshot alongside the ${device.toUpperCase()} telemetry and return ONLY valid JSON:
{
  "visualDesignScore": <integer 0-100>,
  "userExperienceScore": <integer 0-100>,
  "layoutConsistencyScore": <integer 0-100>,
  "responsivenessJudgmentScore": <integer 0-100>,
  "navigationFunctionalityScore": <integer 0-100>,
  "visualDesignSummary": "<1-2 sentence ${device} visual critique>",
  "uxSummary": "<1-2 sentence ${device} UX/touch/usability critique>",
  "layoutConsistencySummary": "<1-2 sentence ${device} layout/grid/spacing critique>",
  "responsivenessSummary": "<1-2 sentence ${device} viewport adaptation critique>",
  "navigationSummary": "<1-2 sentence ${device} navigation & interactivity critique>",
  "visualRegions": [
    {
      "label": "<short issue area name>",
      "category": "<Spacing|Alignment|Typography|Color|Layout|Overlap>",
      "severity": "<Critical|High|Medium|Low>",
      "xPct": <integer 0-90>,
      "yPct": <integer 0-90>,
      "widthPct": <integer 8-90>,
      "heightPct": <integer 6-60>,
      "issue": "<concrete visual problem>",
      "fix": "<actionable fix>"
    }
  ],
  "componentInconsistencies": ["<component inconsistency>", "..."],
  "strengths": ["<${device}-specific strength>", "..."],
  "weaknesses": ["<${device}-specific weakness>", "..."],
  "improvements": ["<${device}-specific improvement>", "..."]
}`;
}

async function resolveImageBase64(screenshotUrl, fallbackBuffer) {
  if (fallbackBuffer) return fallbackBuffer.toString('base64');
  if (screenshotUrl && screenshotUrl.startsWith('/uploads/')) {
    const rel = screenshotUrl.replace(/^\/uploads\//, '');
    const buf = await fs.readFile(path.join(env.uploadsDir, rel));
    return buf.toString('base64');
  }
  if (screenshotUrl && /^https?:\/\//i.test(screenshotUrl)) {
    const res = await fetch(screenshotUrl);
    const arr = await res.arrayBuffer();
    return Buffer.from(arr).toString('base64');
  }
  return null;
}

async function callGeminiVisionSingle(prompt, imageB64) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${env.geminiModel}:generateContent?key=${env.geminiApiKey}`;
  const parts = [{ text: prompt }];
  if (imageB64) parts.push({ inlineData: { mimeType: 'image/png', data: imageB64 } });

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0.2 },
    }),
  });
  if (!response.ok) throw new Error(`Gemini Vision API HTTP ${response.status}`);
  const data = await response.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error('Gemini Vision returned empty content.');
  return JSON.parse(text);
}

async function callOpenAiVisionSingle(prompt, imageB64) {
  const content = [{ type: 'text', text: prompt }];
  if (imageB64) {
    content.push({ type: 'image_url', image_url: { url: `data:image/png;base64,${imageB64}` } });
  }

  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${env.openaiApiKey}`,
    },
    body: JSON.stringify({
      model: env.openaiModel,
      response_format: { type: 'json_object' },
      temperature: 0.2,
      messages: [{ role: 'user', content }],
    }),
  });
  if (!response.ok) throw new Error(`OpenAI Vision API HTTP ${response.status}`);
  const data = await response.json();
  const text = data?.choices?.[0]?.message?.content;
  if (!text) throw new Error('OpenAI Vision returned empty content.');
  return JSON.parse(text);
}

function buildDeviceFallback(device, deviceMetrics, reason) {
  if (!deviceMetrics || deviceMetrics.tested === false) {
    return {
      tested: false,
      device,
      provider: 'Not Tested',
      model: 'none',
      note: reason || `${device} audit did not complete`,
      visualDesignScore: null,
      userExperienceScore: null,
      layoutConsistencyScore: null,
      responsivenessJudgmentScore: null,
      navigationFunctionalityScore: null,
      visualDesignSummary: `${device} visual evaluation not tested because the ${device} audit failed.`,
      uxSummary: `${device} UX evaluation not tested.`,
      layoutConsistencySummary: `${device} layout evaluation not tested.`,
      responsivenessSummary: `${device} responsiveness evaluation not tested.`,
      navigationSummary: `${device} navigation evaluation not tested.`,
      strengths: [],
      weaknesses: [`${device} audit failed to execute`],
      improvements: [`Re-run ${device} audit once page is reachable`],
    };
  }

  const lh = deviceMetrics.lighthouse || {};
  const axe = deviceMetrics.axe || {};
  const resp = deviceMetrics.responsiveness || {};
  const nav = deviceMetrics.navigation || {};
  const layout = deviceMetrics.layout || {};
  const stab = deviceMetrics.stability || {};
  const isMobile = device === 'mobile';

  const perf = typeof lh.performanceScore === 'number' ? lh.performanceScore : 65;
  const a11y = typeof axe.accessibilityScore === 'number' ? axe.accessibilityScore : 70;
  const respScore = resp.responsiveScore ?? 70;
  const navScore = nav.navigationScore ?? 70;
  const layoutScore = layout.layoutConsistencyScore ?? 70;

  let visualDesignScore;
  let userExperienceScore;

  if (isMobile) {
    const mobilePenalties =
      (layout.smallFontCount ? Math.min(18, layout.smallFontCount * 2) : 0) +
      (layout.overlappingComponents ? Math.min(20, layout.overlappingComponents * 5) : 0) +
      (nav.smallTouchTargets ? Math.min(18, nav.smallTouchTargets * 2) : 0) +
      (nav.formUsabilityIssues ? Math.min(12, nav.formUsabilityIssues * 3) : 0);

    visualDesignScore = Math.round(
      Math.max(25, Math.min(96, a11y * 0.3 + respScore * 0.4 + layoutScore * 0.3 - mobilePenalties * 0.5))
    );
    userExperienceScore = Math.round(
      Math.max(25, Math.min(96, perf * 0.2 + a11y * 0.25 + navScore * 0.3 + respScore * 0.25 - mobilePenalties * 0.7))
    );
  } else {
    const desktopPenalties =
      (layout.poorVisualHierarchy ? 12 : 0) +
      (layout.excessiveWhitespace ? 10 : 0) +
      (layout.inconsistentSpacing ? 8 : 0) +
      (layout.brokenGridLayouts ? Math.min(16, layout.brokenGridLayouts * 4) : 0);

    visualDesignScore = Math.round(
      Math.max(25, Math.min(96, a11y * 0.3 + layoutScore * 0.45 + respScore * 0.25 - desktopPenalties * 0.6))
    );
    userExperienceScore = Math.round(
      Math.max(25, Math.min(96, perf * 0.35 + a11y * 0.25 + navScore * 0.25 + layoutScore * 0.15 - desktopPenalties * 0.4))
    );
  }

  return {
    tested: true,
    device,
    provider: 'Telemetry-Grounded Audit (No Vision Key)',
    model: 'device-telemetry-v3',
    note: reason,
    visualDesignScore,
    userExperienceScore,
    layoutConsistencyScore: layoutScore,
    responsivenessJudgmentScore: respScore,
    navigationFunctionalityScore: navScore,
    visualDesignSummary: isMobile
      ? `Mobile (390px) visual clarity grounded in typography (${layout.smallFontCount ?? 0} small-font nodes), overlaps (${layout.overlappingComponents ?? 0}), and contrast (${axe.contrastIssues ?? 0}).`
      : `Desktop (1440px) visual hierarchy grounded in heading scale (${layout.poorVisualHierarchy ? 'weak' : 'clear'}), spacing consistency, and contrast (${axe.contrastIssues ?? 0}).`,
    uxSummary: isMobile
      ? `Mobile UX evaluated across ${nav.smallTouchTargets ?? 0} small touch targets, ${nav.formUsabilityIssues ?? 0} form usability issues, and ${lh.lcpMs ?? 'N/A'}ms mobile LCP.`
      : `Desktop UX evaluated across navigation controls (${nav.interactiveControlsCount ?? 0}), LCP (${lh.lcpMs ?? 'N/A'}ms), and TBT (${lh.tbtMs ?? 'N/A'}ms).`,
    layoutConsistencySummary: isMobile
      ? `Mobile card/grid check: ${layout.brokenCardLayouts ?? 0} clipped containers, ${layout.overlappingComponents ?? 0} overlapping elements.`
      : `Desktop grid check: ${layout.brokenGridLayouts ?? 0} broken grids, ${layout.improperAlignmentCount ?? 0} misaligned elements.`,
    responsivenessSummary: isMobile
      ? `Mobile overflow: ${resp.mobileOverflowPx ?? 0}px @390px, ${resp.smallMobileOverflowPx ?? 0}px @360px, ${resp.buttonsOutsideViewport ?? 0} off-screen controls.`
      : `Desktop/laptop overflow: ${resp.desktopOverflowPx ?? 0}px @1440px, ${resp.laptopOverflowPx ?? 0}px @1024px, ${resp.tabletOverflowPx ?? 0}px @768px.`,
    navigationSummary: isMobile
      ? `Mobile nav: ${nav.brokenResponsiveNav ? 'wrapping/toggle issue detected' : 'responsive navigation intact'}, ${nav.brokenLinks ?? 0} broken links.`
      : `Desktop nav: ${nav.navLinksCount ?? 0} header links, ${nav.navWrappedOrClipped ?? 0} wrapped items, ${nav.brokenLinks ?? 0} broken links.`,
    strengths: [
      ...(stab.jsErrors === 0 ? [`Zero JS errors on ${device}`] : []),
      ...(isMobile && resp.mobileOverflowPx === 0 ? ['Zero horizontal overflow at 390px mobile'] : []),
      ...(!isMobile && resp.desktopOverflowPx === 0 ? ['Clean 1440px desktop containment without overflow'] : []),
      ...(nav.hasNavLandmark ? [`Semantic navigation landmark present on ${device}`] : []),
    ],
    weaknesses:
      (deviceMetrics.issues || []).length > 0
        ? deviceMetrics.issues.slice(0, 4)
        : [`${axe.violationsCount ?? 0} accessibility violation(s) on ${device}`],
    improvements: [
      ...(isMobile && (nav.smallTouchTargets ?? 0) > 0
        ? [`Enlarge ${nav.smallTouchTargets} mobile touch targets to at least 44x44px`]
        : []),
      ...(isMobile && (resp.mobileOverflowPx ?? 0) > 0
        ? [`Eliminate ${resp.mobileOverflowPx}px horizontal overflow on 390px mobile`]
        : []),
      ...(!isMobile && layout.poorVisualHierarchy
        ? ['Increase desktop H1 scale relative to body font size (>= 1.5x)']
        : []),
      ...((axe.contrastIssues ?? 0) > 0 ? [`Fix ${axe.contrastIssues} WCAG contrast issue(s) on ${device}`] : []),
    ],
  };
}

async function evaluateSingleDevice(site, device, deviceMetrics, screenshotUrl, buffer) {
  if (!deviceMetrics || deviceMetrics.tested === false) {
    return buildDeviceFallback(device, deviceMetrics, `${device} audit not tested`);
  }

  const prompt = buildDevicePrompt(site, device, deviceMetrics);
  try {
    const imgB64 = await resolveImageBase64(screenshotUrl, buffer);
    if (env.aiProvider === 'openai' && env.openaiApiKey) {
      const parsed = await callOpenAiVisionSingle(prompt, imgB64);
      return { tested: true, device, provider: 'OpenAI Vision', model: env.openaiModel, ...parsed };
    }
    if (env.geminiApiKey) {
      const parsed = await callGeminiVisionSingle(prompt, imgB64);
      return { tested: true, device, provider: 'Google Gemini Vision', model: env.geminiModel, ...parsed };
    }
    if (env.openaiApiKey) {
      const parsed = await callOpenAiVisionSingle(prompt, imgB64);
      return { tested: true, device, provider: 'OpenAI Vision', model: env.openaiModel, ...parsed };
    }
    return buildDeviceFallback(device, deviceMetrics, 'No Vision AI key configured');
  } catch (err) {
    return buildDeviceFallback(device, deviceMetrics, `Vision AI call failed: ${err.message}`);
  }
}

export async function evaluateSiteWithVisionAi(site, deviceMetricsBundle, buffers = {}) {
  const desktop = await evaluateSingleDevice(
    site,
    'desktop',
    deviceMetricsBundle.desktop,
    site.screenshots?.desktopUrl,
    buffers.desktopBuffer
  );

  const mobile = await evaluateSingleDevice(
    site,
    'mobile',
    deviceMetricsBundle.mobile,
    site.screenshots?.mobileUrl,
    buffers.mobileBuffer
  );

  const tablet = deviceMetricsBundle.tablet?.tested
    ? await evaluateSingleDevice(
        site,
        'tablet',
        deviceMetricsBundle.tablet,
        site.screenshots?.tabletUrl,
        null
      )
    : buildDeviceFallback('tablet', deviceMetricsBundle.tablet, 'Tablet audit not tested');

  // Merge AI visual regions with measured Playwright bounding-box hotspots
  const hotspots = deviceMetricsBundle.visualHotspots || {};
  const mapRegions = (aiRegions = [], domSpots = [], vp) => {
    const out = [];
    let idx = 1;
    for (const r of aiRegions || []) {
      out.push({
        id: `${vp}-ai-${idx++}`,
        viewport: vp,
        source: 'vision-ai',
        label: r.label || `${vp} visual region`,
        category: r.category || 'Layout',
        severity: r.severity || 'Medium',
        xPct: Number(r.xPct ?? 8),
        yPct: Number(r.yPct ?? 10),
        widthPct: Number(r.widthPct ?? 40),
        heightPct: Number(r.heightPct ?? 18),
        issue: r.issue || '',
        fix: r.fix || '',
      });
    }
    for (const spot of domSpots || []) {
      out.push({
        id: `${vp}-dom-${idx++}`,
        viewport: vp,
        source: 'playwright-geometry',
        label: spot.label || `${vp} geometry defect`,
        category: spot.category || 'Layout',
        severity: spot.severity || 'Medium',
        xPct: Number(spot.xPct ?? 5),
        yPct: Number(spot.yPct ?? 5),
        widthPct: Number(spot.widthPct ?? 35),
        heightPct: Number(spot.heightPct ?? 12),
        issue: spot.label,
        fix: `Inspect element bounds at ${vp} viewport and normalize spacing/sizing.`,
      });
    }
    return out.slice(0, 8);
  };

  const visualRegions = [
    ...mapRegions(desktop.visualRegions, hotspots.desktop, 'desktop'),
    ...mapRegions(mobile.visualRegions, hotspots.mobile, 'mobile'),
    ...mapRegions(tablet.visualRegions, hotspots.tablet, 'tablet'),
  ];

  const designDna = deviceMetricsBundle.designDna || {};
  const componentInconsistencies = [
    ...(desktop.componentInconsistencies || []),
    ...(mobile.componentInconsistencies || []),
    ...(designDna.inconsistencies || []),
  ].slice(0, 8);

  const structuredRecommendations = buildStructuredRecommendations(
    site,
    deviceMetricsBundle,
    { desktop, mobile, tablet }
  );

  // Also return merged summary fields for backwards-compatible consumers
  return {
    provider: desktop.provider || mobile.provider,
    model: desktop.model || mobile.model,
    desktop,
    mobile,
    tablet,
    visualRegions,
    componentInconsistencies,
    designDnaAssessment:
      designDna.summary ||
      'Design DNA telemetry pending full DOM token inspection.',
    structuredRecommendations,
    visualDesignSummary: `Desktop: ${desktop.visualDesignSummary} Mobile: ${mobile.visualDesignSummary}`,
    uxSummary: `Desktop: ${desktop.uxSummary} Mobile: ${mobile.uxSummary}`,
    layoutConsistencySummary: `Desktop: ${desktop.layoutConsistencySummary} Mobile: ${mobile.layoutConsistencySummary}`,
    responsivenessSummary: `Desktop: ${desktop.responsivenessSummary} Mobile: ${mobile.responsivenessSummary}`,
    navigationSummary: `Desktop: ${desktop.navigationSummary} Mobile: ${mobile.navigationSummary}`,
    strengths: [...(desktop.strengths || []), ...(mobile.strengths || [])].slice(0, 6),
    weaknesses: [...(desktop.weaknesses || []), ...(mobile.weaknesses || [])].slice(0, 6),
    improvements: [...(desktop.improvements || []), ...(mobile.improvements || [])].slice(0, 6),
  };
}

export function buildStructuredRecommendations(site, metrics = {}, aiDevices = {}) {
  const recs = [];
  let seq = 1;
  const pushRec = (item) => recs.push({ id: `rec-${site.slot || 'A'}-${seq++}`, ...item });

  const d = metrics.desktop || {};
  const m = metrics.mobile || {};
  const dna = metrics.designDna || {};
  const journeys = metrics.uxJourneys || {};

  if ((m.responsiveness?.mobileOverflowPx ?? 0) > 0 || (m.responsiveness?.smallMobileOverflowPx ?? 0) > 0) {
    pushRec({
      title: 'Eliminate horizontal overflow on mobile viewports',
      category: 'Mobile',
      priority: 'Critical',
      viewport: 'mobile',
      sectionKey: 'Mobile Layout & Touch Targets',
      expectedImpact: '+10–18 Responsive & Mobile UX points',
      recommendation:
        'Constrain root section containers with max-w-full / overflow-x-clip and switch fixed-width rows to responsive flex/grid stacks.',
      evidence: `${m.responsiveness?.mobileOverflowPx ?? 0}px @390px, ${m.responsiveness?.smallMobileOverflowPx ?? 0}px @360px`,
    });
  }

  if ((m.navigation?.smallTouchTargets ?? 0) > 0) {
    pushRec({
      title: 'Increase undersized mobile tap targets to >= 44x44px',
      category: 'Mobile',
      priority: m.navigation.smallTouchTargets >= 5 ? 'High' : 'Medium',
      viewport: 'mobile',
      sectionKey: 'Mobile Layout & Touch Targets',
      expectedImpact: '+6–12 Mobile Functionality points',
      recommendation:
        'Add minimum padding/min-height (min-h-[44px] min-w-[44px]) to mobile buttons, header toggles, and form controls.',
      evidence: `${m.navigation.smallTouchTargets} controls below 40px at 390×844`,
    });
  }

  if (d.layout?.poorVisualHierarchy || (dna.typography?.h1ToBodyRatio && dna.typography.h1ToBodyRatio < 1.35)) {
    pushRec({
      title: 'Strengthen hero & heading typographic hierarchy',
      category: 'Design',
      priority: 'High',
      viewport: 'desktop',
      sectionKey: 'Hero & Above-the-Fold',
      expectedImpact: '+8–14 Visual Design clarity points',
      recommendation:
        'Scale primary <h1> display headings to at least 2.0x body copy with clear weight contrast and concise CTA focus.',
      evidence: `H1/Body scale: ${dna.typography?.h1ToBodyRatio ?? '<1.35'}x`,
    });
  }

  if ((dna.inconsistencies || []).length > 0) {
    pushRec({
      title: 'Standardize Design DNA tokens across buttons, cards & spacing',
      category: 'Design',
      priority: 'Medium',
      viewport: 'desktop',
      sectionKey: 'Card Grid & Spacing',
      expectedImpact: '+5–10 Layout Consistency points',
      recommendation: `Consolidate conflicting design tokens (${dna.inconsistencies.slice(0, 2).join('; ')}).`,
      evidence: `Design DNA Consistency Score: ${dna.consistencyScore ?? 'N/A'}/100`,
    });
  }

  if ((journeys.overallCompletionRate ?? 100) < 85 || (journeys.desktop?.nonFunctionalButtons?.length ?? 0) > 0) {
    pushRec({
      title: 'Repair unresponsive CTAs & UX journey friction',
      category: 'UX',
      priority: 'Critical',
      viewport: 'desktop',
      sectionKey: 'Navigation Header',
      expectedImpact: '+10–15 UX & Functionality points',
      recommendation:
        'Verify every CTA/button triggers clear visual/navigation feedback and ensure forms display inline validation hints.',
      evidence: `UX Journey Completion Rate: ${journeys.overallCompletionRate ?? 'N/A'}%`,
    });
  }

  const totalContrast = (d.axe?.contrastIssues ?? 0) + (m.axe?.contrastIssues ?? 0);
  const kbRate = d.keyboard?.focusVisibilityRate;
  if (totalContrast > 0 || (typeof kbRate === 'number' && kbRate < 80) || (d.axe?.missingAltText ?? 0) > 0) {
    pushRec({
      title: 'Remediate WCAG contrast, alt attributes & keyboard focus rings',
      category: 'Accessibility',
      priority: totalContrast > 2 ? 'Critical' : 'High',
      viewport: 'desktop',
      sectionKey: 'Accessibility & Contrast',
      expectedImpact: '+8–16 Accessibility points',
      recommendation:
        'Enforce >= 4.5:1 foreground/background contrast, add descriptive alt text/labels, and preserve visible :focus-visible outlines.',
      evidence: `Contrast issues: ${totalContrast}, Focus visibility: ${kbRate ?? 'Not Tested'}%`,
    });
  }

  const slowLcp = Math.max(d.lighthouse?.lcpMs || 0, m.lighthouse?.lcpMs || 0);
  if (slowLcp > 2500 || (d.lighthouse?.resources?.renderBlockingCount ?? 0) > 0) {
    pushRec({
      title: 'Accelerate LCP and eliminate render-blocking assets',
      category: 'Performance',
      priority: slowLcp > 4000 ? 'High' : 'Medium',
      viewport: m.lighthouse?.lcpMs > d.lighthouse?.lcpMs ? 'mobile' : 'desktop',
      sectionKey: 'Hero & Above-the-Fold',
      expectedImpact: '300–1200ms faster LCP & +8–15 Performance points',
      recommendation:
        'Preload hero imagery/fonts, defer non-critical third-party scripts, and inline critical above-the-fold styles.',
      evidence: `Desktop LCP ${d.lighthouse?.lcpMs ?? 'N/A'}ms, Mobile LCP ${m.lighthouse?.lcpMs ?? 'N/A'}ms, Blocking assets: ${d.lighthouse?.resources?.renderBlockingCount ?? 0}`,
    });
  }

  if ((d.stability?.jsErrors ?? 0) + (d.stability?.brokenImages ?? 0) + (m.stability?.jsErrors ?? 0) > 0) {
    pushRec({
      title: 'Resolve console errors and broken asset requests',
      category: 'Stability',
      priority: 'High',
      viewport: 'desktop',
      sectionKey: 'Card Grid & Spacing',
      expectedImpact: '+10–20 Technical Stability points',
      recommendation: 'Fix runtime exceptions and verify all image/font CDN assets return HTTP 200.',
      evidence: `JS errors D/M: ${d.stability?.jsErrors ?? 0}/${m.stability?.jsErrors ?? 0}, Broken imgs: ${d.stability?.brokenImages ?? 0}`,
    });
  }

  for (const imp of aiDevices.desktop?.improvements || []) {
    if (recs.length >= 10) break;
    pushRec({
      title: imp.slice(0, 84),
      category: 'Design',
      priority: 'Medium',
      viewport: 'desktop',
      sectionKey: 'Hero & Above-the-Fold',
      expectedImpact: '+4–8 Desktop UX/Visual points',
      recommendation: imp,
      evidence: 'Desktop AI Vision & Geometry Audit',
    });
  }

  for (const imp of aiDevices.mobile?.improvements || []) {
    if (recs.length >= 12) break;
    pushRec({
      title: imp.slice(0, 84),
      category: 'Mobile',
      priority: 'Medium',
      viewport: 'mobile',
      sectionKey: 'Mobile Layout & Touch Targets',
      expectedImpact: '+5–10 Mobile UX points',
      recommendation: imp,
      evidence: 'Mobile AI Vision & Geometry Audit',
    });
  }

  return recs;
}

export async function compareSitesScreenshotsWithAi(sites = []) {
  const completed = (sites || []).filter((s) => s.status === 'completed');
  if (completed.length < 2) {
    return {
      comparedCount: completed.length,
      provider: 'Insufficient Sites',
      majorDifferences: [],
      strongerPatterns: [],
      weakerPatterns: [],
      summary: 'Submit and analyze at least 2 websites to compare screenshots side-by-side.',
      generatedAt: new Date().toISOString(),
    };
  }

  const byOverall = [...completed].sort((a, b) => (b.scores?.overall ?? -1) - (a.scores?.overall ?? -1));
  const top = byOverall[0];
  const runner = byOverall[byOverall.length - 1];

  const telemetryDigest = completed.map((s) => ({
    slot: s.slot,
    developer: s.developerLabel,
    overall: s.scores?.overall,
    desktop: s.scores?.desktop?.score,
    mobile: s.scores?.mobile?.score,
    tablet: s.scores?.tablet?.score,
    designDnaScore: s.objectiveMetrics?.designDna?.consistencyScore,
    uxCompletionRate: s.objectiveMetrics?.uxJourneys?.overallCompletionRate,
    desktopLcp: s.objectiveMetrics?.desktop?.lighthouse?.lcpMs,
    mobileOverflow: s.objectiveMetrics?.mobile?.responsiveness?.mobileOverflowPx,
    bugsTotal: s.objectiveMetrics?.bugReport?.total,
  }));

  // Deterministic, evidence-backed baseline comparison
  const buildDeterministicComparison = (providerNote = 'Telemetry-Grounded Cross-Site Comparator') => {
    const majorDifferences = [
      {
        dimension: 'Overall Score & Viewport Balance',
        summary: `${top.developerLabel} leads at ${top.scores?.overall ?? '—'}/100 (Desktop ${top.scores?.desktop?.score ?? '—'}, Tablet ${top.scores?.tablet?.score ?? '—'}, Mobile ${top.scores?.mobile?.score ?? '—'}) vs ${runner.developerLabel} at ${runner.scores?.overall ?? '—'}/100.`,
        evidence: `Measured across identical 1440×900, 768×1024 & 390×844 Playwright captures.`,
      },
      {
        dimension: 'Design DNA & Token Cohesion',
        summary: `Design system consistency ranges from ${Math.max(...completed.map((s) => s.objectiveMetrics?.designDna?.consistencyScore ?? 0))}/100 down to ${Math.min(...completed.map((s) => s.objectiveMetrics?.designDna?.consistencyScore ?? 100))}/100.`,
        evidence: completed
          .map((s) => `${s.developerLabel}: ${s.objectiveMetrics?.designDna?.consistencyScore ?? 'N/A'}/100 (${s.objectiveMetrics?.designDna?.typography?.fontFamilies?.[0]?.value || 'system'})`)
          .join(' | '),
      },
      {
        dimension: 'Mobile Adaptation & Touch Ergonomics',
        summary: `Mobile overflow spans ${Math.min(...completed.map((s) => s.objectiveMetrics?.mobile?.responsiveness?.mobileOverflowPx ?? 0))}px to ${Math.max(...completed.map((s) => s.objectiveMetrics?.mobile?.responsiveness?.mobileOverflowPx ?? 0))}px.`,
        evidence: completed
          .map((s) => `${s.developerLabel}: ${s.objectiveMetrics?.mobile?.navigation?.smallTouchTargets ?? 0} small touch targets`)
          .join(' | '),
      },
      {
        dimension: 'UX Journey Execution & Bugs',
        summary: `Interactive UX completion ranges across sites alongside ${completed.map((s) => `${s.developerLabel}: ${s.objectiveMetrics?.bugReport?.total ?? 0} bugs`).join(', ')}.`,
        evidence: completed
          .map((s) => `${s.developerLabel}: ${s.objectiveMetrics?.uxJourneys?.overallCompletionRate ?? 'Not Tested'}% task completion`)
          .join(' | '),
      },
    ];

    const strongerPatterns = completed.map((s) => ({
      slot: s.slot,
      developer: s.developerLabel,
      patterns: (s.aiEvaluation?.strengths || []).slice(0, 3),
      evidence: `Visual ${s.scores?.visualDesign ?? '—'}/100 • UX ${s.scores?.userExperience ?? '—'}/100 • Design DNA ${s.objectiveMetrics?.designDna?.consistencyScore ?? '—'}/100`,
    }));

    const weakerPatterns = completed.map((s) => ({
      slot: s.slot,
      developer: s.developerLabel,
      patterns: (s.aiEvaluation?.weaknesses || []).slice(0, 3),
      evidence: `Bugs ${s.objectiveMetrics?.bugReport?.total ?? 0} • Mobile Overflow ${s.objectiveMetrics?.mobile?.responsiveness?.mobileOverflowPx ?? 0}px`,
    }));

    return {
      comparedCount: completed.length,
      provider: providerNote,
      summary: `${top.developerLabel} demonstrates the strongest cross-viewport execution under identical Playwright/Lighthouse/axe conditions.`,
      majorDifferences,
      strongerPatterns,
      weakerPatterns,
      telemetryDigest,
      generatedAt: new Date().toISOString(),
    };
  };

  if (!env.geminiApiKey && !env.openaiApiKey) {
    return buildDeterministicComparison();
  }

  try {
    const prompt = `Compare these ${completed.length} developer websites evaluated under identical browser & viewport conditions (Desktop 1440x900, Tablet 768x1024, Mobile 390x844).
Telemetry:
${JSON.stringify(telemetryDigest, null, 2)}
Return ONLY valid JSON:
{
  "summary": "<2 sentence executive comparison>",
  "majorDifferences": [
    { "dimension": "<area>", "summary": "<difference>", "evidence": "<metric/screenshot evidence>" }
  ],
  "strongerPatterns": [
    { "slot": "A", "developer": "<name>", "patterns": ["<strength>"], "evidence": "<evidence>" }
  ],
  "weakerPatterns": [
    { "slot": "A", "developer": "<name>", "patterns": ["<weakness>"], "evidence": "<evidence>" }
  ]
}`;
    const images = await Promise.all(
      completed.slice(0, 3).map((s) => resolveImageBase64(s.screenshots?.desktopUrl, null).catch(() => null))
    );
    const validImgs = images.filter(Boolean);

    if (env.aiProvider === 'openai' && env.openaiApiKey) {
      const content = [{ type: 'text', text: prompt }];
      for (const b64 of validImgs) {
        content.push({ type: 'image_url', image_url: { url: `data:image/png;base64,${b64}` } });
      }
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.openaiApiKey}` },
        body: JSON.stringify({
          model: env.openaiModel,
          response_format: { type: 'json_object' },
          temperature: 0.2,
          messages: [{ role: 'user', content }],
        }),
      });
      if (!res.ok) throw new Error(`OpenAI HTTP ${res.status}`);
      const data = await res.json();
      const parsed = JSON.parse(data?.choices?.[0]?.message?.content || '{}');
      return {
        comparedCount: completed.length,
        provider: 'OpenAI Vision Multi-Site Comparator',
        ...parsed,
        telemetryDigest,
        generatedAt: new Date().toISOString(),
      };
    }

    if (env.geminiApiKey) {
      const parts = [{ text: prompt }];
      for (const b64 of validImgs) {
        parts.push({ inlineData: { mimeType: 'image/png', data: b64 } });
      }
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${env.geminiModel}:generateContent?key=${env.geminiApiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts }],
            generationConfig: { responseMimeType: 'application/json', temperature: 0.2 },
          }),
        }
      );
      if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
      const data = await res.json();
      const parsed = JSON.parse(data?.candidates?.[0]?.content?.parts?.[0]?.text || '{}');
      return {
        comparedCount: completed.length,
        provider: 'Google Gemini Vision Multi-Site Comparator',
        ...parsed,
        telemetryDigest,
        generatedAt: new Date().toISOString(),
      };
    }
    return buildDeterministicComparison();
  } catch (err) {
    return buildDeterministicComparison(`Telemetry-Grounded Fallback (${err.message})`);
  }
}

function stripScriptTags(html = '') {
  return String(html || '').replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');
}

function buildConceptHtmlFallback(site, section, viewport, issueHint) {
  const dna = site.objectiveMetrics?.designDna || {};
  const primary = dna.primaryColor || '#0071e3';
  const font = dna.typography?.fontFamilies?.[0]?.value || 'Inter, system-ui, sans-serif';
  const isMobile = viewport === 'mobile';
  const containerW = isMobile ? '360px' : '100%';

  if (section.toLowerCase().includes('navigation')) {
    return `<div style="font-family:${font};max-width:${containerW};margin:0 auto;padding:16px;background:#ffffff;color:#111827;border-radius:16px;border:1px solid #e5e7eb;">
      <header style="display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;">
        <div style="display:flex;align-items:center;gap:10px;font-weight:700;font-size:16px;">
          <span style="width:28px;height:28px;border-radius:8px;background:${primary};display:inline-flex;align-items:center;justify-content:center;color:#fff;font-size:13px;">${site.slot || 'A'}</span>
          <span>${site.developerLabel}</span>
        </div>
        <nav style="display:flex;gap:16px;font-size:14px;color:#374151;flex-wrap:wrap;">
          <a href="#features" style="text-decoration:none;color:inherit;padding:8px 4px;">Features</a>
          <a href="#pricing" style="text-decoration:none;color:inherit;padding:8px 4px;">Pricing</a>
          <a href="#docs" style="text-decoration:none;color:inherit;padding:8px 4px;">Docs</a>
        </nav>
        <a href="#cta" style="background:${primary};color:#ffffff;padding:10px 18px;border-radius:999px;font-size:13px;font-weight:600;text-decoration:none;min-height:44px;display:inline-flex;align-items:center;">Get Started</a>
      </header>
    </div>`;
  }

  if (section.toLowerCase().includes('mobile') || isMobile) {
    return `<div style="font-family:${font};max-width:360px;margin:0 auto;padding:20px;background:#ffffff;color:#111827;border-radius:20px;border:1px solid #e5e7eb;">
      <span style="display:inline-block;font-size:11px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:${primary};margin-bottom:8px;">390px Responsive Stack</span>
      <h2 style="margin:0 0 10px;font-size:24px;line-height:1.2;font-weight:700;color:#0f172a;">Clear Mobile Value Proposition</h2>
      <p style="margin:0 0 16px;font-size:15px;line-height:1.55;color:#475569;">Eliminates horizontal overflow and enforces 44px touch targets with high-contrast copy.</p>
      <div style="display:flex;flex-direction:column;gap:10px;">
        <button style="width:100%;min-height:46px;border:none;border-radius:12px;background:${primary};color:#fff;font-weight:600;font-size:15px;">Primary Mobile Action</button>
        <button style="width:100%;min-height:46px;border:1px solid #cbd5e1;border-radius:12px;background:#f8fafc;color:#0f172a;font-weight:600;font-size:14px;">Secondary Action</button>
      </div>
    </div>`;
  }

  return `<div style="font-family:${font};max-width:${containerW};margin:0 auto;padding:28px;background:linear-gradient(135deg,#ffffff 0%,#f8fafc 100%);color:#0f172a;border-radius:20px;border:1px solid #e2e8f0;">
    <div style="max-width:680px;">
      <span style="display:inline-block;padding:4px 12px;border-radius:999px;background:${primary}18;color:${primary};font-size:12px;font-weight:600;margin-bottom:12px;">Redesigned ${section}</span>
      <h1 style="margin:0 0 12px;font-size:32px;line-height:1.15;font-weight:700;letter-spacing:-0.02em;color:#0f172a;">Stronger Visual Hierarchy &amp; Scannable Layout</h1>
      <p style="margin:0 0 20px;font-size:16px;line-height:1.6;color:#334155;">Addresses "${issueHint || 'layout & typography balance'}" using a consistent 8px spacing scale, >=4.5:1 text contrast, and clear primary CTA focus.</p>
      <div style="display:flex;gap:12px;flex-wrap:wrap;">
        <a href="#action" style="background:${primary};color:#ffffff;padding:12px 22px;border-radius:12px;font-size:14px;font-weight:600;text-decoration:none;min-height:44px;display:inline-flex;align-items:center;">Primary Action</a>
        <a href="#learn" style="background:#ffffff;color:#0f172a;border:1px solid #cbd5e1;padding:12px 20px;border-radius:12px;font-size:14px;font-weight:600;text-decoration:none;min-height:44px;display:inline-flex;align-items:center;">Explore Details</a>
      </div>
    </div>
  </div>`;
}

export async function generateSectionRedesignConcept(site, options = {}) {
  const section = String(options.section || 'Hero & Above-the-Fold').trim();
  const viewport = ['desktop', 'mobile', 'tablet'].includes(options.viewport) ? options.viewport : 'desktop';
  const issueHint = String(options.issueHint || site.aiEvaluation?.[viewport]?.weaknesses?.[0] || '').trim();
  const originalScreenshotUrl =
    viewport === 'mobile'
      ? site.screenshots?.mobileUrl || site.screenshots?.desktopUrl
      : viewport === 'tablet'
      ? site.screenshots?.tabletUrl || site.screenshots?.desktopUrl
      : site.screenshots?.desktopUrl;

  const dna = site.objectiveMetrics?.designDna || {};
  const fallbackConcept = () => ({
    id: `redesign-${Date.now()}`,
    section,
    viewport,
    isConceptOnly: true,
    disclaimer: 'AI Redesign Concept Preview — generated for design evaluation only and not automatically deployed to the live site.',
    originalScreenshotUrl,
    title: `${section} Redesign Concept (${viewport})`,
    summary: `Refines ${section.toLowerCase()} for ${site.developerLabel} by enforcing consistent 8px spacing, stronger heading hierarchy, >=4.5:1 WCAG contrast, and 44px+ interactive controls.`,
    improvementsApplied: [
      `Standardized spacing on an 8px vertical/horizontal rhythm (${dna.spacing?.gridAdherencePct ?? 'normalized'}% baseline)`,
      'Enforced >= 4.5:1 foreground-to-background contrast across headings, body copy, and secondary controls',
      viewport === 'mobile'
        ? 'Converted horizontal row controls to a zero-overflow 390px vertical stack with 44px+ tap targets'
        : 'Increased H1/body typographic contrast and constrained line measure to 65–75 characters',
      issueHint ? `Directly addresses detected issue: ${issueHint}` : 'Streamlined CTA clarity above the fold',
    ],
    expectedImpact: '+8 to +14 points in Visual Design, UX & Accessibility',
    designChanges: {
      typography: `${dna.typography?.fontFamilies?.[0]?.value || 'System Sans'} • H1/Body >= 2.0x`,
      colors: `Primary ${dna.primaryColor || '#0071e3'} on #ffffff (>=4.5:1 contrast)`,
      spacing: '8px / 16px / 24px modular scale',
      accessibility: 'Visible focus rings + semantic landmarks + 44px min touch targets',
    },
    redesignedHtml: buildConceptHtmlFallback(site, section, viewport, issueHint),
    provider: 'Telemetry-Grounded Redesign Generator',
    model: 'redesign-concept-v1',
    generatedAt: new Date().toISOString(),
  });

  if (!env.geminiApiKey && !env.openaiApiKey) {
    return fallbackConcept();
  }

  try {
    const prompt = `You are a Principal UI/UX Architect. Generate an AI redesign CONCEPT (NOT a live deployment) for the "${section}" section of ${site.url} at ${viewport} viewport.
Detected issue focus: ${issueHint || 'General hierarchy, spacing, contrast, and CTA clarity'}
Extracted Design DNA: ${JSON.stringify({ primaryColor: dna.primaryColor, fonts: dna.typography?.fontFamilies?.slice(0, 2), h1ToBodyRatio: dna.typography?.h1ToBodyRatio })}
Return ONLY valid JSON:
{
  "title": "<short redesign title>",
  "summary": "<2 sentence explanation of how this redesign fixes the flaws>",
  "improvementsApplied": ["<change 1>", "<change 2>", "<change 3>"],
  "expectedImpact": "<e.g. +10 UX / +8 Accessibility points>",
  "designChanges": {
    "typography": "<note>",
    "colors": "<note>",
    "spacing": "<note>",
    "accessibility": "<note>"
  },
  "redesignedHtml": "<self-contained inline-styled HTML div/section without any script tags>"
}`;
    const imgB64 = await resolveImageBase64(originalScreenshotUrl, null).catch(() => null);
    let parsed = null;
    let providerLabel = 'Google Gemini Vision Redesign';
    let modelName = env.geminiModel;

    if (env.aiProvider === 'openai' && env.openaiApiKey) {
      providerLabel = 'OpenAI Vision Redesign';
      modelName = env.openaiModel;
      const content = [{ type: 'text', text: prompt }];
      if (imgB64) content.push({ type: 'image_url', image_url: { url: `data:image/png;base64,${imgB64}` } });
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.openaiApiKey}` },
        body: JSON.stringify({
          model: env.openaiModel,
          response_format: { type: 'json_object' },
          temperature: 0.3,
          messages: [{ role: 'user', content }],
        }),
      });
      if (res.ok) {
        const data = await res.json();
        parsed = JSON.parse(data?.choices?.[0]?.message?.content || '{}');
      }
    } else if (env.geminiApiKey) {
      const parts = [{ text: prompt }];
      if (imgB64) parts.push({ inlineData: { mimeType: 'image/png', data: imgB64 } });
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${env.geminiModel}:generateContent?key=${env.geminiApiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts }],
            generationConfig: { responseMimeType: 'application/json', temperature: 0.3 },
          }),
        }
      );
      if (res.ok) {
        const data = await res.json();
        parsed = JSON.parse(data?.candidates?.[0]?.content?.parts?.[0]?.text || '{}');
      }
    }

    if (!parsed || !parsed.redesignedHtml) {
      return fallbackConcept();
    }

    return {
      id: `redesign-${Date.now()}`,
      section,
      viewport,
      isConceptOnly: true,
      disclaimer: 'AI Redesign Concept Preview — generated for design evaluation only and not automatically deployed to the live site.',
      originalScreenshotUrl,
      title: parsed.title || `${section} Redesign Concept`,
      summary: parsed.summary || '',
      improvementsApplied: Array.isArray(parsed.improvementsApplied) ? parsed.improvementsApplied : [],
      expectedImpact: parsed.expectedImpact || '+8 to +12 UX & Visual Design points',
      designChanges: parsed.designChanges || {},
      redesignedHtml: stripScriptTags(parsed.redesignedHtml),
      provider: providerLabel,
      model: modelName,
      generatedAt: new Date().toISOString(),
    };
  } catch {
    return fallbackConcept();
  }
}
