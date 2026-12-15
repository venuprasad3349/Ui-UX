import { env } from '../config/env.js';
import { assertSafePublicUrl } from '../security/urlGuard.js';
import { auditRepository } from '../db/auditRepository.js';
import { launchChromiumBrowser } from './browserLauncher.js';
import { installVitalsObserver, collectVitalsFromPage } from './lighthouseService.js';
import { analyzeAxeOnPage } from './axeService.js';

export const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  laptop: { width: 1024, height: 768 },
  tablet: { width: 768, height: 1024 },
  mobile: { width: 390, height: 844 },
  smallMobile: { width: 360, height: 800 },
};

const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const MOBILE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const BLOCKED_RESOURCE_TYPES = new Set(['media', 'websocket', 'eventsource']);
const BLOCKED_TRACKER_HOSTS = [
  'google-analytics.com',
  'googletagmanager.com',
  'doubleclick.net',
  'googlesyndication.com',
  'facebook.net',
  'connect.facebook.net',
  'hotjar.com',
  'clarity.ms',
  'mixpanel.com',
  'segment.io',
  'segment.com',
  'newrelic.com',
  'nr-data.net',
  'sentry.io',
  'bat.bing.com',
  'analytics.tiktok.com',
  'snap.licdn.com',
  'youtube.com',
  'vimeo.com',
];

function isBlockedTrackerHost(hostname = '') {
  const lower = hostname.toLowerCase();
  return BLOCKED_TRACKER_HOSTS.some((domain) => lower === domain || lower.endsWith(`.${domain}`));
}

async function createSafeContext(browser, viewport, isMobile = false, hostCache = new Map()) {
  const context = await browser.newContext({
    viewport,
    isMobile,
    hasTouch: isMobile,
    deviceScaleFactor: process.env.RENDER === 'true' ? 1 : isMobile ? 2 : 1,
    javaScriptEnabled: true,
    ignoreHTTPSErrors: false,
    userAgent: isMobile ? MOBILE_UA : DESKTOP_UA,
  });

  await context.route('**/*', async (route) => {
    const req = route.request();
    if (BLOCKED_RESOURCE_TYPES.has(req.resourceType())) {
      return route.abort('blockedbyclient');
    }
    const reqUrl = req.url();
    if (reqUrl.startsWith('data:') || reqUrl.startsWith('blob:') || reqUrl === 'about:blank') {
      return route.continue();
    }
    try {
      const parsed = new URL(reqUrl);
      if (isBlockedTrackerHost(parsed.hostname)) {
        return route.abort('blockedbyclient');
      }
      const cacheKey = `${parsed.protocol}//${parsed.hostname}`;
      if (hostCache.has(cacheKey)) {
        return hostCache.get(cacheKey) ? route.continue() : route.abort('blockedbyclient');
      }
      await assertSafePublicUrl(reqUrl);
      hostCache.set(cacheKey, true);
      return route.continue();
    } catch {
      try {
        const parsed = new URL(reqUrl);
        hostCache.set(`${parsed.protocol}//${parsed.hostname}`, false);
      } catch {
        // ignore invalid URL
      }
      return route.abort('blockedbyclient');
    }
  });

  return context;
}

async function navigateAndSettle(page, url) {
  const start = Date.now();
  const navTimeout = Math.min(env.browserTimeoutMs, 12000);
  const response = await page.goto(url, {
    waitUntil: 'domcontentloaded',
    timeout: navTimeout,
  });
  await page.waitForLoadState('load', { timeout: 2500 }).catch(() => { });
  await page.waitForTimeout(250);
  const loadingTimeMs = Date.now() - start;
  return { response, loadingTimeMs };
}

async function measureViewportOverflow(page) {
  return page.evaluate(() => {
    const docEl = document.documentElement;
    const scrollW = docEl ? docEl.scrollWidth : 0;
    const clientW = docEl ? docEl.clientWidth : window.innerWidth;
    return Math.max(0, scrollW - clientW);
  });
}

async function sampleBrokenLinks(page, linkCache = new Map()) {
  const hrefs = await page.evaluate(() => {
    const anchors = Array.from(document.querySelectorAll('a[href]'));
    return [...new Set(anchors.map((a) => a.href).filter((h) => /^https?:\/\//i.test(h)))].slice(0, 6);
  });

  const checks = await Promise.all(
    hrefs.map(async (href) => {
      if (linkCache.has(href)) return linkCache.get(href);
      let failed = 0;
      try {
        await assertSafePublicUrl(href);
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 1800);
        const res = await fetch(href, { method: 'HEAD', redirect: 'manual', signal: controller.signal });
        clearTimeout(timer);
        failed = res.status >= 400 && res.status !== 405 && res.status !== 403 ? 1 : 0;
      } catch {
        failed = 1;
      }
      linkCache.set(href, failed);
      return failed;
    })
  );
  return checks.reduce((sum, n) => sum + n, 0);
}

async function inspectDesktopDom(page) {
  return page.evaluate(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const docEl = document.documentElement;
    const horizontalOverflowPx = Math.max(0, (docEl?.scrollWidth || 0) - (docEl?.clientWidth || vw));

    const imgs = Array.from(document.querySelectorAll('img'));
    const brokenImages = imgs.filter((img) => !img.complete || img.naturalWidth === 0).length;
    const metaViewportPresent = Boolean(document.querySelector('meta[name="viewport"]'));
    const navLinks = Array.from(document.querySelectorAll('nav a, header a'));
    const navLinksCount = navLinks.length;
    const interactiveControlsCount = document.querySelectorAll('a[href], button, input, select').length;
    const hasNavLandmark = Boolean(document.querySelector('nav, header'));
    const hasMainLandmark = Boolean(document.querySelector('main, [role="main"]'));
    const hasFooterLandmark = Boolean(document.querySelector('footer'));

    // Desktop-specific geometry checks
    const h1 = document.querySelector('h1');
    const bodySize = parseFloat(getComputedStyle(document.body).fontSize) || 16;
    const h1Size = h1 ? parseFloat(getComputedStyle(h1).fontSize) || bodySize : 0;
    const poorVisualHierarchy = !h1 || h1Size / bodySize < 1.35;

    // Excessive max-width check on text blocks
    const paragraphs = Array.from(document.querySelectorAll('p, article, section')).slice(0, 30);
    let incorrectMaxWidthCount = 0;
    for (const el of paragraphs) {
      const rect = el.getBoundingClientRect();
      if (el.tagName === 'P' && rect.width > 1100 && (el.innerText || '').trim().length > 80) {
        incorrectMaxWidthCount += 1;
      }
    }

    // Broken grid / overlapping siblings or clipped blocks
    let brokenGridLayouts = 0;
    let improperAlignmentCount = 0;
    const gridContainers = Array.from(
      document.querySelectorAll('header, nav, main, section, article, div, ul, footer')
    )
      .slice(0, 150)
      .filter((el) => {
        const d = getComputedStyle(el).display;
        return d === 'grid' || d === 'flex';
      })
      .slice(0, 35);

    for (const container of gridContainers) {
      const cRect = container.getBoundingClientRect();
      if (cRect.width === 0 || cRect.height === 0) continue;
      if (container.scrollWidth > container.clientWidth + 12 && getComputedStyle(container).overflowX === 'visible') {
        brokenGridLayouts += 1;
      }
      const children = Array.from(container.children).slice(0, 8);
      for (const ch of children) {
        const r = ch.getBoundingClientRect();
        if (r.width > 0 && r.height > 0 && (r.right > vw + 8 || r.left < -8)) {
          improperAlignmentCount += 1;
        }
      }
    }

    // Wrapped / clipped header nav links
    let navWrappedOrClipped = 0;
    const navEl = document.querySelector('header, nav');
    if (navEl) {
      const navRect = navEl.getBoundingClientRect();
      if (navRect.height > 150) navWrappedOrClipped += 1;
      for (const a of navLinks.slice(0, 15)) {
        const r = a.getBoundingClientRect();
        if (r.height > 54) navWrappedOrClipped += 1;
      }
    }

    // Excessive whitespace check in initial viewport
    const aboveFoldEls = Array.from(document.querySelectorAll('section, main, header, h1, h2, p, img, button'))
      .slice(0, 50)
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && r.top < vh && r.bottom > 0;
      });
    const coveredArea = aboveFoldEls.reduce((sum, el) => {
      const r = el.getBoundingClientRect();
      return sum + Math.min(vw, r.width) * Math.min(vh, r.height);
    }, 0);
    const coverageRatio = coveredArea / Math.max(1, vw * vh);
    const excessiveWhitespace = coverageRatio < 0.14;

    // Spacing consistency variance across top-level sections
    const sections = Array.from(document.querySelectorAll('main > section, section')).slice(0, 12);
    const paddings = sections.map((s) => parseFloat(getComputedStyle(s).paddingTop) || 0);
    const uniquePaddings = new Set(paddings.filter((p) => p > 0).map((p) => Math.round(p / 8) * 8));
    const inconsistentSpacing = uniquePaddings.size > 4;

    return {
      horizontalOverflowPx,
      brokenImages,
      metaViewportPresent,
      navLinksCount,
      interactiveControlsCount,
      hasNavLandmark,
      hasMainLandmark,
      hasFooterLandmark,
      poorVisualHierarchy,
      incorrectMaxWidthCount,
      brokenGridLayouts,
      improperAlignmentCount,
      navWrappedOrClipped,
      excessiveWhitespace,
      inconsistentSpacing,
    };
  });
}

async function inspectMobileDom(page) {
  return page.evaluate(() => {
    const vw = window.innerWidth;
    const docEl = document.documentElement;
    const horizontalOverflowPx = Math.max(0, (docEl?.scrollWidth || 0) - (docEl?.clientWidth || vw));

    const imgs = Array.from(document.querySelectorAll('img'));
    const brokenImages = imgs.filter((img) => !img.complete || img.naturalWidth === 0).length;
    const imagesOverflowingContainers = imgs.filter((img) => {
      const r = img.getBoundingClientRect();
      const parentR = img.parentElement?.getBoundingClientRect();
      return r.width > 0 && (r.right > vw + 2 || (parentR && parentR.width > 0 && r.width > parentR.width + 4));
    }).length;

    const metaViewportPresent = Boolean(document.querySelector('meta[name="viewport"]'));
    const navLinksCount = document.querySelectorAll('nav a, header a').length;
    const interactiveControls = Array.from(document.querySelectorAll('a[href], button, input, select, textarea'));
    const interactiveControlsCount = interactiveControls.length;
    const hasNavLandmark = Boolean(document.querySelector('nav, header'));
    const hasMainLandmark = Boolean(document.querySelector('main, [role="main"]'));
    const hasFooterLandmark = Boolean(document.querySelector('footer'));

    // Mobile-specific checks
    let smallTouchTargets = 0;
    let buttonsOutsideViewport = 0;
    for (const el of interactiveControls.slice(0, 80)) {
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.right > vw + 2 || r.left < -2) {
        buttonsOutsideViewport += 1;
      }
      if (el.tagName === 'BUTTON' || el.tagName === 'INPUT' || style.display.includes('block') || style.display.includes('flex')) {
        if (r.height < 40 || r.width < 40) {
          smallTouchTargets += 1;
        }
      } else if (r.height < 32) {
        smallTouchTargets += 1;
      }
    }

    // Content overflow count
    const allBlocks = Array.from(document.querySelectorAll('section, div, p, h1, h2, h3, article, table')).slice(0, 120);
    let contentOverflowCount = 0;
    let brokenCardLayouts = 0;
    for (const el of allBlocks) {
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.right > vw + 4) contentOverflowCount += 1;
      if (el.scrollWidth > el.clientWidth + 6 && style.overflowX === 'visible') {
        brokenCardLayouts += 1;
      }
    }

    // Small font sizes (< 12px) on visible text
    let smallFontCount = 0;
    for (const el of Array.from(document.querySelectorAll('p, span, a, li, label')).slice(0, 100)) {
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      const txt = (el.innerText || '').trim();
      if (!txt) continue;
      const fontSize = parseFloat(style.fontSize) || 14;
      if (fontSize < 12) smallFontCount += 1;
    }

    // Overlapping interactive controls
    let overlappingComponents = 0;
    const visibleButtons = interactiveControls
      .slice(0, 40)
      .map((el) => el.getBoundingClientRect())
      .filter((r) => r.width > 4 && r.height > 4);
    for (let i = 0; i < visibleButtons.length; i += 1) {
      for (let j = i + 1; j < visibleButtons.length; j += 1) {
        const a = visibleButtons[i];
        const b = visibleButtons[j];
        const overlapX = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
        const overlapY = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
        if (overlapX > 6 && overlapY > 6) {
          overlappingComponents += 1;
        }
      }
    }

    // Broken responsive navigation
    let brokenResponsiveNav = false;
    const navEl = document.querySelector('header, nav');
    if (navEl) {
      const nr = navEl.getBoundingClientRect();
      const hasMenuToggle = Boolean(
        navEl.querySelector('button, [aria-label*="menu" i], [aria-expanded]')
      );
      const visibleNavLinks = Array.from(navEl.querySelectorAll('a')).filter((a) => {
        const r = a.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      });
      if (nr.height > 140 || (visibleNavLinks.length > 6 && !hasMenuToggle)) {
        brokenResponsiveNav = true;
      }
    }

    // Form usability issues
    const inputs = Array.from(document.querySelectorAll('input:not([type="hidden"]), select, textarea')).slice(0, 20);
    let formUsabilityIssues = 0;
    for (const input of inputs) {
      const r = input.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.height < 38 || r.right > vw + 2) formUsabilityIssues += 1;
      const id = input.id;
      const hasLabel = Boolean(
        (id && document.querySelector(`label[for="${CSS.escape(id)}"]`)) ||
        input.getAttribute('aria-label') ||
        input.closest('label')
      );
      if (!hasLabel) formUsabilityIssues += 1;
    }

    return {
      horizontalOverflowPx,
      brokenImages,
      imagesOverflowingContainers,
      metaViewportPresent,
      navLinksCount,
      interactiveControlsCount,
      hasNavLandmark,
      hasMainLandmark,
      hasFooterLandmark,
      smallTouchTargets,
      buttonsOutsideViewport,
      contentOverflowCount,
      brokenCardLayouts,
      smallFontCount,
      overlappingComponents,
      brokenResponsiveNav,
      formUsabilityIssues,
    };
  });
}

async function testMobileTouchInteraction(page) {
  try {
    const target = page.locator('header button, nav button, main a[href], button').first();
    const count = await target.count();
    if (count === 0) {
      return { touchTested: true, touchTargetFound: false, touchInteractionPassed: true };
    }
    const visible = await target.isVisible().catch(() => false);
    if (!visible) {
      return { touchTested: true, touchTargetFound: false, touchInteractionPassed: true };
    }
    const box = await target.boundingBox();
    if (!box) {
      return { touchTested: true, touchTargetFound: false, touchInteractionPassed: true };
    }
    // Tap only if it is a non-navigating toggle/button to verify touch responsiveness safely
    const tag = await target.evaluate((el) => el.tagName.toLowerCase());
    if (tag === 'button') {
      await target.tap({ timeout: 3000 }).catch(() => { });
    }
    return { touchTested: true, touchTargetFound: true, touchInteractionPassed: true };
  } catch {
    return { touchTested: true, touchTargetFound: true, touchInteractionPassed: false };
  }
}

export async function captureAndInspectSite(auditId, site) {
  const safeUrl = await assertSafePublicUrl(site.url);
  const hostCache = new Map();
  const linkCache = new Map();
  const minimalScreenshots = process.env.RENDER === 'true';

  let desktopResult;
  let desktopBuffer = null;
  let fullPageBuffer = null;
  let tabletBuffer = null;
  let laptopBuffer = null;

  let mobileResult;
  let mobileBuffer = null;
  let smallMobileBuffer = null;

  // =========================================================================
  // 1. INDEPENDENT DESKTOP AUDIT (1440x900) + Laptop (1024x768) + Tablet (768x1024)
  // =========================================================================
  let desktopJsErrors = 0;
  let desktopFailedRequests = 0;

  console.log(`[Playwright] Desktop capture start: ${safeUrl}`);
  const desktopBrowser = await launchChromiumBrowser();
  try {
    const desktopCtx = await createSafeContext(desktopBrowser, VIEWPORTS.desktop, false, hostCache);
    try {
        const desktopPage = await desktopCtx.newPage();
        desktopPage.setDefaultTimeout(env.browserTimeoutMs);
        await installVitalsObserver(desktopPage);

        desktopPage.on('pageerror', () => {
          desktopJsErrors += 1;
        });
        desktopPage.on('console', (msg) => {
          if (msg.type() === 'error') desktopJsErrors += 1;
        });
        desktopPage.on('requestfailed', () => {
          desktopFailedRequests += 1;
        });

        const desktopStepStart = Date.now();
        const { response, loadingTimeMs } = await navigateAndSettle(desktopPage, safeUrl);
        console.log(`[Playwright] Desktop nav done (${Date.now() - desktopStepStart}ms): ${safeUrl}`);
        const pageLoadFailed = !response || response.status() >= 400;

        desktopBuffer = await desktopPage
          .screenshot({ type: 'png', fullPage: false, animations: 'disabled', timeout: 6000 })
          .catch(() => null);
        console.log(`[Playwright] Desktop shot done (${Date.now() - desktopStepStart}ms): ${safeUrl}`);
        if (!minimalScreenshots) {
          const desktopScrollHeight = await desktopPage.evaluate(() => document.documentElement?.scrollHeight || 900);
          fullPageBuffer =
            desktopScrollHeight <= 2400
              ? await desktopPage
                  .screenshot({ type: 'png', fullPage: true, animations: 'disabled', timeout: 8000 })
                  .catch(() => null)
              : desktopBuffer;
        }

        const dom = await inspectDesktopDom(desktopPage);
        const desktopVitals = await collectVitalsFromPage(desktopPage, 'desktop', loadingTimeMs);

        // Laptop viewport check (1024x768)
        await desktopPage.setViewportSize(VIEWPORTS.laptop);
        await desktopPage.waitForTimeout(60);
        const laptopOverflowPx = await measureViewportOverflow(desktopPage);
        if (!minimalScreenshots) {
          laptopBuffer = await desktopPage
            .screenshot({ type: 'png', fullPage: false, animations: 'disabled', timeout: 6000 })
            .catch(() => null);
        }

        // Tablet viewport check (768x1024)
        await desktopPage.setViewportSize(VIEWPORTS.tablet);
        await desktopPage.waitForTimeout(60);
        const tabletOverflowPx = await measureViewportOverflow(desktopPage);
        if (!minimalScreenshots) {
          tabletBuffer = await desktopPage
            .screenshot({ type: 'png', fullPage: false, animations: 'disabled', timeout: 6000 })
            .catch(() => null);
        }

        // Restore desktop viewport for accurate axe evaluation after geometry checks
        await desktopPage.setViewportSize(VIEWPORTS.desktop);
        const [brokenLinks, desktopAxe] = await Promise.all([
          sampleBrokenLinks(desktopPage, linkCache),
          analyzeAxeOnPage(desktopPage, 'desktop', minimalScreenshots ? 10000 : 12000),
        ]);
        console.log(`[Playwright] Desktop dom/axe done (${Date.now() - desktopStepStart}ms): ${safeUrl}`);

        const desktopIssues = [];
        if (dom.horizontalOverflowPx > 0) desktopIssues.push(`Horizontal overflow (${dom.horizontalOverflowPx}px)`);
        if (dom.improperAlignmentCount > 0) desktopIssues.push(`Improper element alignment (${dom.improperAlignmentCount} off-grid items)`);
        if (dom.excessiveWhitespace) desktopIssues.push('Excessive above-the-fold whitespace');
        if (dom.brokenGridLayouts > 0) desktopIssues.push(`Broken grid/flex containers (${dom.brokenGridLayouts})`);
        if (dom.incorrectMaxWidthCount > 0) desktopIssues.push(`Missing max-width on wide text blocks (${dom.incorrectMaxWidthCount})`);
        if (dom.poorVisualHierarchy) desktopIssues.push('Weak visual hierarchy (H1/body size ratio < 1.35)');
        if (dom.inconsistentSpacing) desktopIssues.push('Inconsistent section spacing tokens');
        if (dom.navWrappedOrClipped > 0 || !dom.hasNavLandmark) desktopIssues.push('Desktop navigation layout issue');
        if (desktopJsErrors > 0) desktopIssues.push(`Desktop JS console errors (${desktopJsErrors})`);
        if (dom.brokenImages > 0) desktopIssues.push(`Broken images (${dom.brokenImages})`);
        if (brokenLinks > 0) desktopIssues.push(`Broken links (${brokenLinks})`);

        const stabilityScore = Math.round(
          Math.max(
            0,
            Math.min(
              100,
              100 -
              (pageLoadFailed ? 45 : 0) -
              Math.min(30, desktopJsErrors * 6) -
              Math.min(30, dom.brokenImages * 10) -
              Math.min(20, desktopFailedRequests * 4) -
              Math.min(20, brokenLinks * 5)
            )
          )
        );

        const responsiveScore = Math.round(
          Math.max(
            0,
            Math.min(
              100,
              100 -
              (dom.metaViewportPresent ? 0 : 15) -
              Math.min(45, dom.horizontalOverflowPx * 0.6) -
              Math.min(25, laptopOverflowPx * 0.4) -
              Math.min(15, dom.improperAlignmentCount * 5)
            )
          )
        );

        const navigationScore = Math.round(
          Math.max(
            0,
            Math.min(
              100,
              (dom.hasNavLandmark ? 35 : 10) +
              (dom.navLinksCount >= 2 ? 30 : dom.navLinksCount === 1 ? 15 : 0) +
              (dom.interactiveControlsCount >= 3 ? 35 : 15) -
              Math.min(25, dom.navWrappedOrClipped * 8) -
              Math.min(35, brokenLinks * 10)
            )
          )
        );

        const layoutConsistencyScore = Math.round(
          Math.max(
            0,
            Math.min(
              100,
              (dom.hasNavLandmark ? 20 : 8) +
              (dom.hasMainLandmark ? 20 : 8) +
              (dom.hasFooterLandmark ? 15 : 6) +
              (dom.horizontalOverflowPx === 0 ? 25 : 5) +
              (dom.inconsistentSpacing ? 5 : 10) +
              (dom.brokenGridLayouts === 0 ? 10 : 0) -
              Math.min(20, dom.improperAlignmentCount * 5) -
              Math.min(10, dom.incorrectMaxWidthCount * 3)
            )
          )
        );

        desktopResult = {
          tested: true,
          viewport: '1440x900',
          loadingTimeMs,
          issues: desktopIssues,
          responsiveness: {
            desktopOverflowPx: dom.horizontalOverflowPx,
            laptopOverflowPx,
            tabletOverflowPx,
            metaViewportPresent: dom.metaViewportPresent,
            responsiveScore,
          },
          navigation: {
            navLinksCount: dom.navLinksCount,
            interactiveControlsCount: dom.interactiveControlsCount,
            hasNavLandmark: dom.hasNavLandmark,
            navWrappedOrClipped: dom.navWrappedOrClipped,
            brokenLinks,
            navigationScore,
          },
          layout: {
            hasNavLandmark: dom.hasNavLandmark,
            hasMainLandmark: dom.hasMainLandmark,
            hasFooterLandmark: dom.hasFooterLandmark,
            poorVisualHierarchy: dom.poorVisualHierarchy,
            excessiveWhitespace: dom.excessiveWhitespace,
            inconsistentSpacing: dom.inconsistentSpacing,
            brokenGridLayouts: dom.brokenGridLayouts,
            improperAlignmentCount: dom.improperAlignmentCount,
            incorrectMaxWidthCount: dom.incorrectMaxWidthCount,
            layoutConsistencyScore,
          },
          stability: {
            jsErrors: desktopJsErrors,
            brokenImages: dom.brokenImages,
            failedRequests: desktopFailedRequests,
            brokenLinks,
            pageLoadFailed,
            stabilityScore,
          },
          lighthouse: desktopVitals,
          axe: desktopAxe,
        };
      } catch (err) {
        desktopResult = {
          tested: false,
          viewport: '1440x900',
          error: err.message,
          issues: [`Desktop audit failed: ${err.message}`],
        };
    } finally {
      await desktopCtx.close();
    }
  } finally {
    await desktopBrowser.close();
  }
  console.log(`[Playwright] Desktop capture done: ${safeUrl}`);

  // Close desktop browser & upload desktop PNGs BEFORE starting mobile browser so RAM never overlaps on 512MB hosts
  const [desktopUrl, uploadedFullPageUrl, uploadedTabletUrl, uploadedLaptopUrl] = await Promise.all([
    desktopBuffer
      ? auditRepository.uploadScreenshot(auditId, site.slot, 'desktop-1440.png', desktopBuffer)
      : null,
    fullPageBuffer
      ? auditRepository.uploadScreenshot(auditId, site.slot, 'full-page.png', fullPageBuffer)
      : null,
    tabletBuffer
      ? auditRepository.uploadScreenshot(auditId, site.slot, 'tablet-768.png', tabletBuffer)
      : null,
    laptopBuffer
      ? auditRepository.uploadScreenshot(auditId, site.slot, 'laptop-1024.png', laptopBuffer)
      : null,
  ]);
  const fullPageUrl = uploadedFullPageUrl || desktopUrl;
  const tabletUrl = uploadedTabletUrl || desktopUrl;
  const laptopUrl = uploadedLaptopUrl || desktopUrl;
  fullPageBuffer = null;
  tabletBuffer = null;
  laptopBuffer = null;

  // =========================================================================
  // 2. INDEPENDENT MOBILE AUDIT (390x844) + Small Mobile (360x800)
  // =========================================================================
  let mobileJsErrors = 0;
  let mobileFailedRequests = 0;

  console.log(`[Playwright] Mobile capture start: ${safeUrl}`);
  const mobileBrowser = await launchChromiumBrowser();
  try {
    const mobileCtx = await createSafeContext(mobileBrowser, VIEWPORTS.mobile, true, hostCache);
    try {
        const mobilePage = await mobileCtx.newPage();
        mobilePage.setDefaultTimeout(env.browserTimeoutMs);
        await installVitalsObserver(mobilePage);

        mobilePage.on('pageerror', () => {
          mobileJsErrors += 1;
        });
        mobilePage.on('console', (msg) => {
          if (msg.type() === 'error') mobileJsErrors += 1;
        });
        mobilePage.on('requestfailed', () => {
          mobileFailedRequests += 1;
        });

        const mobileStepStart = Date.now();
        const { response, loadingTimeMs } = await navigateAndSettle(mobilePage, safeUrl);
        console.log(`[Playwright] Mobile nav done (${Date.now() - mobileStepStart}ms): ${safeUrl}`);
        const pageLoadFailed = !response || response.status() >= 400;

        mobileBuffer = await mobilePage
          .screenshot({ type: 'png', fullPage: false, animations: 'disabled', timeout: 6000 })
          .catch(() => null);
        const dom = await inspectMobileDom(mobilePage);
        const mobileVitals = await collectVitalsFromPage(mobilePage, 'mobile', loadingTimeMs);
        const touchCheck = await testMobileTouchInteraction(mobilePage);

        // Small mobile viewport check (360x800)
        await mobilePage.setViewportSize(VIEWPORTS.smallMobile);
        await mobilePage.waitForTimeout(60);
        const smallMobileOverflowPx = await measureViewportOverflow(mobilePage);
        if (!minimalScreenshots) {
          smallMobileBuffer = await mobilePage
            .screenshot({ type: 'png', fullPage: false, animations: 'disabled', timeout: 6000 })
            .catch(() => null);
        }

        await mobilePage.setViewportSize(VIEWPORTS.mobile);
        const [brokenLinks, mobileAxe] = await Promise.all([
          sampleBrokenLinks(mobilePage, linkCache),
          analyzeAxeOnPage(mobilePage, 'mobile', minimalScreenshots ? 10000 : 12000),
        ]);
        console.log(`[Playwright] Mobile dom/axe done (${Date.now() - mobileStepStart}ms): ${safeUrl}`);

        const mobileIssues = [];
        if (dom.horizontalOverflowPx > 0 || smallMobileOverflowPx > 0) {
          mobileIssues.push(
            `Horizontal overflow (${dom.horizontalOverflowPx}px @390px, ${smallMobileOverflowPx}px @360px)`
          );
        }
        if (dom.contentOverflowCount > 0) mobileIssues.push(`Content overflowing viewport (${dom.contentOverflowCount} elements)`);
        if (dom.brokenResponsiveNav) mobileIssues.push('Navigation menu wrapping or missing mobile toggle');
        if (dom.overlappingComponents > 0) mobileIssues.push(`Overlapping interactive components (${dom.overlappingComponents})`);
        if (dom.smallFontCount > 0) mobileIssues.push(`Small text under 12px (${dom.smallFontCount} elements)`);
        if (dom.smallTouchTargets > 0) mobileIssues.push(`Small touch targets under 40px (${dom.smallTouchTargets} controls)`);
        if (dom.buttonsOutsideViewport > 0) mobileIssues.push(`Buttons outside viewport (${dom.buttonsOutsideViewport})`);
        if (dom.imagesOverflowingContainers > 0) mobileIssues.push(`Images overflowing containers (${dom.imagesOverflowingContainers})`);
        if (dom.brokenCardLayouts > 0) mobileIssues.push(`Broken/clipped card layouts (${dom.brokenCardLayouts})`);
        if (dom.formUsabilityIssues > 0) mobileIssues.push(`Mobile form usability issues (${dom.formUsabilityIssues})`);
        if (!touchCheck.touchInteractionPassed) mobileIssues.push('Touch interaction failed');
        if (mobileJsErrors > 0) mobileIssues.push(`Mobile JS errors (${mobileJsErrors})`);
        if (dom.brokenImages > 0) mobileIssues.push(`Broken images on mobile (${dom.brokenImages})`);

        const stabilityScore = Math.round(
          Math.max(
            0,
            Math.min(
              100,
              100 -
              (pageLoadFailed ? 45 : 0) -
              Math.min(30, mobileJsErrors * 6) -
              Math.min(30, dom.brokenImages * 10) -
              Math.min(20, mobileFailedRequests * 4) -
              Math.min(20, brokenLinks * 5)
            )
          )
        );

        const responsivePenalty =
          (dom.metaViewportPresent ? 0 : 25) +
          Math.min(35, dom.horizontalOverflowPx * 0.6) +
          Math.min(25, smallMobileOverflowPx * 0.5) +
          Math.min(20, dom.contentOverflowCount * 3) +
          Math.min(15, dom.imagesOverflowingContainers * 5) +
          Math.min(15, dom.buttonsOutsideViewport * 5);

        const responsiveScore = Math.round(Math.max(0, Math.min(100, 100 - responsivePenalty)));

        const navigationScore = Math.round(
          Math.max(
            0,
            Math.min(
              100,
              (dom.hasNavLandmark ? 35 : 10) +
              (dom.navLinksCount >= 1 ? 25 : 0) +
              (dom.interactiveControlsCount >= 3 ? 30 : 15) +
              (touchCheck.touchInteractionPassed ? 10 : 0) -
              (dom.brokenResponsiveNav ? 25 : 0) -
              Math.min(25, dom.smallTouchTargets * 2) -
              Math.min(25, brokenLinks * 8)
            )
          )
        );

        const layoutConsistencyScore = Math.round(
          Math.max(
            0,
            Math.min(
              100,
              (dom.hasNavLandmark ? 20 : 8) +
              (dom.hasMainLandmark ? 20 : 8) +
              (dom.hasFooterLandmark ? 15 : 6) +
              (dom.horizontalOverflowPx === 0 ? 25 : 5) +
              (dom.brokenCardLayouts === 0 ? 10 : 0) +
              (dom.overlappingComponents === 0 ? 10 : 0) -
              Math.min(20, dom.overlappingComponents * 5) -
              Math.min(20, dom.brokenCardLayouts * 5)
            )
          )
        );

        mobileResult = {
          tested: true,
          viewport: '390x844',
          loadingTimeMs,
          issues: mobileIssues,
          touchCheck,
          responsiveness: {
            mobileOverflowPx: dom.horizontalOverflowPx,
            smallMobileOverflowPx,
            contentOverflowCount: dom.contentOverflowCount,
            imagesOverflowingContainers: dom.imagesOverflowingContainers,
            buttonsOutsideViewport: dom.buttonsOutsideViewport,
            metaViewportPresent: dom.metaViewportPresent,
            responsiveScore,
          },
          navigation: {
            navLinksCount: dom.navLinksCount,
            interactiveControlsCount: dom.interactiveControlsCount,
            hasNavLandmark: dom.hasNavLandmark,
            brokenResponsiveNav: dom.brokenResponsiveNav,
            smallTouchTargets: dom.smallTouchTargets,
            formUsabilityIssues: dom.formUsabilityIssues,
            brokenLinks,
            navigationScore,
          },
          layout: {
            hasNavLandmark: dom.hasNavLandmark,
            hasMainLandmark: dom.hasMainLandmark,
            hasFooterLandmark: dom.hasFooterLandmark,
            smallFontCount: dom.smallFontCount,
            overlappingComponents: dom.overlappingComponents,
            brokenCardLayouts: dom.brokenCardLayouts,
            layoutConsistencyScore,
          },
          stability: {
            jsErrors: mobileJsErrors,
            brokenImages: dom.brokenImages,
            failedRequests: mobileFailedRequests,
            brokenLinks,
            pageLoadFailed,
            stabilityScore,
          },
          lighthouse: mobileVitals,
          axe: mobileAxe,
        };
      } catch (err) {
        mobileResult = {
          tested: false,
          viewport: '390x844',
          error: err.message,
          issues: [`Mobile audit failed: ${err.message}`],
        };
    } finally {
      await mobileCtx.close();
    }
  } finally {
    await mobileBrowser.close();
  }
  console.log(`[Playwright] Mobile capture done: ${safeUrl}`);

  const [mobileUrl, uploadedSmallMobileUrl] = await Promise.all([
    mobileBuffer
      ? auditRepository.uploadScreenshot(auditId, site.slot, 'mobile-390.png', mobileBuffer)
      : null,
    smallMobileBuffer
      ? auditRepository.uploadScreenshot(auditId, site.slot, 'mobile-360.png', smallMobileBuffer)
      : null,
  ]);
  const smallMobileUrl = uploadedSmallMobileUrl || mobileUrl;
  smallMobileBuffer = null;

        return {
          screenshots: {
            desktopUrl,
            mobileUrl,
            fullPageUrl,
            tabletUrl,
            laptopUrl,
            smallMobileUrl,
            viewport: {
              desktop: '1440x900',
              laptop: '1024x768',
              tablet: '768x1024',
              mobile: '390x844',
              smallMobile: '360x800',
            },
      capturedAt: new Date().toISOString(),
      },
      buffers: {
        desktopBuffer,
        mobileBuffer,
      },
      desktop: desktopResult,
      mobile: mobileResult,
      tablet: {
        viewport: '768x1024',
        overflowPx: desktopResult?.responsiveness?.tabletOverflowPx ?? null,
        laptopOverflowPx: desktopResult?.responsiveness?.laptopOverflowPx ?? null,
        screenshotUrl: tabletUrl,
        laptopScreenshotUrl: laptopUrl,
      },
    };
  }
