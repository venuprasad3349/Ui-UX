import AxeBuilder from '@axe-core/playwright';
import { env } from '../config/env.js';
import { assertSafePublicUrl } from '../security/urlGuard.js';
import { launchChromiumBrowser } from './browserLauncher.js';

const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const MOBILE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const FAST_AXE_RULES = [
  'image-alt',
  'input-image-alt',
  'svg-img-alt',
  'label',
  'button-name',
  'link-name',
  'aria-input-field-name',
  'tabindex',
  'focus-order-semantics',
  'scrollable-region-focusable',
  'html-has-lang',
  'document-title',
  'heading-order',
  'landmark-one-main',
  'bypass',
];

async function runDomAccessibilityFallback(page, device, reason) {
  try {
    const check = await page.evaluate(() => {
      const imgs = Array.from(document.querySelectorAll('img'));
      const missingAltText = imgs.filter(
        (img) => !img.hasAttribute('alt') && img.getAttribute('role') !== 'presentation'
      ).length;

      const controls = Array.from(document.querySelectorAll('button, a[href], input:not([type="hidden"]), select, textarea'));
      let missingLabels = 0;
      for (const el of controls.slice(0, 150)) {
        const tag = el.tagName.toLowerCase();
        const aria = (el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || el.getAttribute('title') || '').trim();
        if (tag === 'input' || tag === 'select' || tag === 'textarea') {
          const id = el.getAttribute('id');
          const hasLabel = (id && document.querySelector(`label[for="${CSS.escape(id)}"]`)) || el.closest('label');
          if (!aria && !hasLabel && !(el.getAttribute('placeholder') || '').trim()) missingLabels += 1;
        } else {
          const txt = (el.innerText || el.textContent || '').trim();
          const imgAlt = el.querySelector('img[alt]')?.getAttribute('alt')?.trim();
          if (!txt && !aria && !imgAlt) missingLabels += 1;
        }
      }

      const keyboardIssues = Array.from(document.querySelectorAll('[tabindex]')).filter((el) => {
        const val = Number(el.getAttribute('tabindex'));
        return !Number.isNaN(val) && val > 0;
      }).length;

      const hasLang = Boolean((document.documentElement?.getAttribute('lang') || '').trim());
      const hasTitle = Boolean((document.title || '').trim());
      const hasMain = Boolean(document.querySelector('main, [role="main"]'));

      const topViolations = [];
      if (missingAltText > 0) topViolations.push({ id: 'image-alt', impact: 'critical', description: `${missingAltText} image(s) missing alt text` });
      if (missingLabels > 0) topViolations.push({ id: 'label', impact: 'serious', description: `${missingLabels} interactive element(s) missing accessible name/label` });
      if (keyboardIssues > 0) topViolations.push({ id: 'tabindex', impact: 'serious', description: `${keyboardIssues} element(s) with positive tabindex` });
      if (!hasLang) topViolations.push({ id: 'html-has-lang', impact: 'serious', description: 'Document missing lang attribute' });
      if (!hasTitle) topViolations.push({ id: 'document-title', impact: 'serious', description: 'Document missing title element' });
      if (!hasMain) topViolations.push({ id: 'landmark-one-main', impact: 'moderate', description: 'Missing main landmark' });

      return { missingAltText, missingLabels, keyboardIssues, hasLang, hasTitle, hasMain, topViolations };
    });

    const penalty =
      Math.min(24, check.missingAltText * 4) +
      Math.min(24, check.missingLabels * 4) +
      Math.min(12, check.keyboardIssues * 4) +
      (check.hasLang ? 0 : 6) +
      (check.hasTitle ? 0 : 6) +
      (check.hasMain ? 0 : 4);

    return {
      tested: true,
      device,
      source: 'dom-a11y-fallback',
      note: reason,
      accessibilityScore: Math.round(Math.max(25, Math.min(100, 100 - penalty))),
      violationsCount: check.topViolations.length,
      contrastIssues: 0,
      missingLabels: check.missingLabels,
      missingAltText: check.missingAltText,
      keyboardIssues: check.keyboardIssues,
      topViolations: check.topViolations,
    };
  } catch {
    return null;
  }
}

export async function analyzeAxeOnPage(page, device = 'desktop', timeoutMs = 10000) {
  try {
    let timer;
    let builder = new AxeBuilder({ page });
    if (process.env.RENDER === 'true') {
      builder = builder.exclude('svg').exclude('iframe').withRules(FAST_AXE_RULES);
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
    const fallback = await runDomAccessibilityFallback(page, device, err.message);
    if (fallback) return fallback;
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
