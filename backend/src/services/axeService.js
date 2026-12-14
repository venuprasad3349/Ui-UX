import AxeBuilder from '@axe-core/playwright';
import { env } from '../config/env.js';
import { assertSafePublicUrl } from '../security/urlGuard.js';
import { launchChromiumBrowser } from './browserLauncher.js';

const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const MOBILE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

export async function analyzeAxeOnPage(page, device = 'desktop', timeoutMs = 10000) {
  try {
    let timer;
    let builder = new AxeBuilder({ page });
    if (process.env.RENDER === 'true') {
      builder = builder
        .exclude('svg')
        .exclude('iframe')
        .disableRules(['color-contrast', 'color-contrast-enhanced']);
    }
    const results = await Promise.race([
      builder.analyze(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`axe-core ${device} timed out after ${timeoutMs}ms`)), timeoutMs);
      }),
    ]).finally(() => clearTimeout(timer));
    const violations = results.violations || [];

    const countById = (ids) =>
      violations
        .filter((v) => ids.includes(v.id))
        .reduce((sum, v) => sum + (v.nodes?.length || 1), 0);

    const contrastIssues = countById(['color-contrast', 'color-contrast-enhanced']);
    const missingLabels = countById(['label', 'button-name', 'link-name', 'aria-input-field-name']);
    const missingAltText = countById(['image-alt', 'input-image-alt', 'svg-img-alt']);
    const keyboardIssues = countById(['tabindex', 'focus-order-semantics', 'scrollable-region-focusable']);

    const penalty = violations.reduce((sum, v) => {
      const weight =
        v.impact === 'critical' ? 9 : v.impact === 'serious' ? 6 : v.impact === 'moderate' ? 3 : 1.5;
      return sum + weight;
    }, 0);

    const accessibilityScore = Math.round(Math.max(0, Math.min(100, 100 - penalty)));

    return {
      tested: true,
      device,
      accessibilityScore,
      violationsCount: violations.length,
      contrastIssues,
      missingLabels,
      missingAltText,
      keyboardIssues,
      topViolations: violations.slice(0, 6).map((v) => ({
        id: v.id,
        impact: v.impact || 'minor',
        description: v.help || v.description,
      })),
    };
  } catch (err) {
    return {
      tested: false,
      device,
      accessibilityScore: null,
      violationsCount: 0,
      contrastIssues: 0,
      missingLabels: 0,
      missingAltText: 0,
      keyboardIssues: 0,
      topViolations: [],
      error: `axe-core ${device} audit failed: ${err.message}`,
    };
  }
}

export async function runAxeAccessibilityAudit(rawUrl, device = 'desktop') {
  const safeUrl = await assertSafePublicUrl(rawUrl);
  const isMobile = device === 'mobile';
  const browser = await launchChromiumBrowser();
  const hostCache = new Map();

  try {
    const context = await browser.newContext({
      viewport: isMobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      isMobile,
      hasTouch: isMobile,
      deviceScaleFactor: isMobile ? 2 : 1,
      userAgent: isMobile ? MOBILE_UA : DESKTOP_UA,
    });
    await context.route('**/*', async (route) => {
      const reqUrl = route.request().url();
      if (reqUrl.startsWith('data:') || reqUrl.startsWith('blob:') || reqUrl === 'about:blank') {
        return route.continue();
      }
      try {
        const parsed = new URL(reqUrl);
        const key = `${parsed.protocol}//${parsed.hostname}`;
        if (hostCache.has(key)) {
          return hostCache.get(key) ? route.continue() : route.abort('blockedbyclient');
        }
        await assertSafePublicUrl(reqUrl);
        hostCache.set(key, true);
        return route.continue();
      } catch {
        return route.abort('blockedbyclient');
      }
    });

    const page = await context.newPage();
    page.setDefaultTimeout(env.browserTimeoutMs);
    await page.goto(safeUrl, { waitUntil: 'domcontentloaded', timeout: env.browserTimeoutMs });
    await page.waitForLoadState('load', { timeout: 7000 }).catch(() => {});
    await page.waitForLoadState('networkidle', { timeout: 2000 }).catch(() => {});

    return await analyzeAxeOnPage(page, device);
  } catch (err) {
    return {
      tested: false,
      device,
      accessibilityScore: null,
      violationsCount: 0,
      contrastIssues: 0,
      missingLabels: 0,
      missingAltText: 0,
      keyboardIssues: 0,
      topViolations: [],
      error: `axe-core ${device} audit failed: ${err.message}`,
    };
  } finally {
    await browser.close();
  }
}
