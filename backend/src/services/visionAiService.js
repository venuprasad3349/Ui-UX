import fs from 'node:fs/promises';
import path from 'node:path';
import { env } from '../config/env.js';

function buildDevicePrompt(site, device, deviceMetrics) {
  const isMobile = device === 'mobile';
  return `You are a Principal Product Designer & UX Auditor evaluating ONLY the ${device.toUpperCase()} experience (${isMobile ? '390x844 mobile' : '1440x900 desktop'}).
Website Slot: ${site.slot}
Developer Label: ${site.developerLabel}
URL: ${site.url}

Measured ${device.toUpperCase()} Telemetry (DO NOT copy or reference the other device):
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

  // Also return merged summary fields for backwards-compatible consumers
  return {
    provider: desktop.provider || mobile.provider,
    model: desktop.model || mobile.model,
    desktop,
    mobile,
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
