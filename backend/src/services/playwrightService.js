import { env } from '../config/env.js';
import { assertSafePublicUrl } from '../security/urlGuard.js';
import { auditRepository } from '../db/auditRepository.js';
import { launchChromiumBrowser } from './browserLauncher.js';
import { installVitalsObserver, collectVitalsFromPage } from './lighthouseService.js';
import { analyzeAxeOnPage } from './axeService.js';
import { extractDesignDna } from './designDnaService.js';
import { runUxJourneyTests } from './uxJourneyService.js';
import { runKeyboardAndSemanticAudit } from './keyboardA11yService.js';
import { buildStructuredBugs } from './bugHunterService.js';
import { emitProgress } from './progressService.js';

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

  const brokenUrls = [];
  const checks = await Promise.all(
    hrefs.map(async (href) => {
      if (linkCache.has(href)) {
        const val = linkCache.get(href);
        if (val > 0) brokenUrls.push(href);
        return val;
      }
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
      if (failed > 0) brokenUrls.push(href);
      return failed;
    })
  );
  return { count: checks.reduce((sum, n) => sum + n, 0), urls: brokenUrls };
}

async function inspectViewportGeometry(page, viewportKey, label) {
  try {
    const raw = await page.evaluate(() => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const docEl = document.documentElement;
      const overflowPx = Math.max(0, (docEl?.scrollWidth || 0) - (docEl?.clientWidth || vw));

      const hotspots = [];
      const addSpot = (el, labelText, category, severity) => {
        if (!el || hotspots.length >= 6) return;
        const r = el.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0 || r.top > vh) return;
        hotspots.push({
          label: labelText,
          category,
          severity,
          xPct: Math.max(0, Math.min(95, Math.round((r.left / vw) * 100))),
          yPct: Math.max(0, Math.min(95, Math.round((r.top / vh) * 100))),
          widthPct: Math.max(4, Math.min(100, Math.round((r.width / vw) * 100))),
          heightPct: Math.max(3, Math.min(100, Math.round((r.height / vh) * 100))),
        });
      };

      const controls = Array.from(document.querySelectorAll('a[href], button, input, select, textarea')).slice(0, 70);
      let smallTouchTargets = 0;
      let offscreenControls = 0;
      const boxes = [];
      for (const el of controls) {
        const st = getComputedStyle(el);
        if (st.display === 'none' || st.visibility === 'hidden') continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        boxes.push({ r, el });
        if (r.right > vw + 2 || r.left < -2) {
          offscreenControls += 1;
          addSpot(el, 'Control clips outside viewport', 'Overflow', 'High');
        }
        if (el.tagName === 'BUTTON' || el.tagName === 'INPUT') {
          if (r.height < 40 || r.width < 40) {
            smallTouchTargets += 1;
            addSpot(el, `Small target (${Math.round(r.width)}x${Math.round(r.height)}px)`, 'Spacing', 'Medium');
          }
        }
      }

      let overlappingComponents = 0;
      for (let i = 0; i < Math.min(boxes.length, 35); i += 1) {
        for (let j = i + 1; j < Math.min(boxes.length, 35); j += 1) {
          const a = boxes[i].r;
          const b = boxes[j].r;
          const ox = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
          const oy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
          if (ox > 6 && oy > 6) {
            overlappingComponents += 1;
            addSpot(boxes[i].el, 'Overlapping interactive element', 'Layout', 'High');
          }
        }
      }

      let smallFontCount = 0;
      for (const el of Array.from(document.querySelectorAll('p, span, a, li, label')).slice(0, 80)) {
        const st = getComputedStyle(el);
        if (st.display === 'none' || st.visibility === 'hidden') continue;
        if (!(el.innerText || '').trim()) continue;
        if ((parseFloat(st.fontSize) || 14) < 12) {
          smallFontCount += 1;
          addSpot(el, 'Unreadable small text (<12px)', 'Typography', 'Medium');
        }
      }

      const navEl = document.querySelector('header, nav');
      let brokenNav = false;
      if (navEl) {
        const nr = navEl.getBoundingClientRect();
        const links = Array.from(navEl.querySelectorAll('a')).filter((a) => {
          const r = a.getBoundingClientRect();
          return r.width > 0 && r.height > 0;
        });
        const wrapped = links.filter((a) => a.getBoundingClientRect().height > 54).length;
        const hasToggle = Boolean(navEl.querySelector('button, [aria-expanded], [aria-label*="menu" i]'));
        if (nr.height > 155 || wrapped > 1 || (vw <= 768 && links.length > 6 && !hasToggle)) {
          brokenNav = true;
          addSpot(navEl, 'Navigation wrapping or missing responsive toggle', 'Alignment', 'High');
        }
      }

      let layoutBreaks = 0;
      for (const el of Array.from(document.querySelectorAll('section, article, div, img')).slice(0, 80)) {
        const st = getComputedStyle(el);
        if (st.display === 'none') continue;
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.right > vw + 6) {
          layoutBreaks += 1;
          addSpot(el, 'Container overflows viewport width', 'Layout', 'High');
        }
      }

      return {
        width: vw,
        height: vh,
        overflowPx,
        smallTouchTargets,
        offscreenControls,
        overlappingComponents,
        smallFontCount,
        brokenNav,
        layoutBreaks,
        hotspots,
      };
    });

    const penalty =
      Math.min(40, raw.overflowPx * 0.6) +
      Math.min(20, raw.overlappingComponents * 5) +
      (raw.brokenNav ? 15 : 0) +
      Math.min(15, raw.smallTouchTargets * 2) +
      Math.min(10, raw.smallFontCount * 2) +
      Math.min(15, raw.layoutBreaks * 3);

    return {
      tested: true,
      key: viewportKey,
      label,
      dimensions: `${raw.width}x${raw.height}`,
      ...raw,
      score: Math.round(Math.max(15, Math.min(100, 100 - penalty))),
    };
  } catch (err) {
    return {
      tested: false,
      key: viewportKey,
      label,
      error: err.message,
      score: null,
    };
  }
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
  let tabletResult = { tested: false, viewport: '768x1024', issues: ['Tablet audit did not run'] };
  let designDna = { tested: false };
  let desktopJourney = { tested: false, device: 'desktop', steps: [], taskCompletionRate: null };
  let mobileJourney = { tested: false, device: 'mobile', steps: [], taskCompletionRate: null };
  let desktopViewportMetrics = { tested: false, key: 'desktop', label: 'Desktop (1440×900)' };
  let laptopViewportMetrics = { tested: false, key: 'laptop', label: 'Laptop (1024×768)' };
  let tabletViewportMetrics = { tested: false, key: 'tablet', label: 'Tablet (768×1024)' };
  let mobileViewportMetrics = { tested: false, key: 'mobile', label: 'Mobile (390×844)' };
  let smallMobileViewportMetrics = { tested: false, key: 'smallMobile', label: 'Small Mobile (360×800)' };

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
  const desktopConsoleErrors = [];
  const desktopFailedUrls = [];

  console.log(`[Playwright] Desktop capture start: ${safeUrl}`);
  emitProgress({
    auditId,
    slot: site.slot,
    url: site.url,
    developerLabel: site.developerLabel,
    status: 'running',
    siteStatus: 'analyzing',
    stage: 'initializing_browser',
    message: `Initializing Chromium browser for ${site.developerLabel} (Desktop 1440×900)...`,
    viewports: { desktop: 'running' },
  });
  const desktopBrowser = await launchChromiumBrowser();
  try {
    const desktopCtx = await createSafeContext(desktopBrowser, VIEWPORTS.desktop, false, hostCache);
    try {
        const desktopPage = await desktopCtx.newPage();
        desktopPage.setDefaultTimeout(env.browserTimeoutMs);
        await installVitalsObserver(desktopPage);

        desktopPage.on('pageerror', (err) => {
          desktopJsErrors += 1;
          if (desktopConsoleErrors.length < 5) desktopConsoleErrors.push(err?.message || 'Page error');
        });
        desktopPage.on('console', (msg) => {
          if (msg.type() === 'error') {
            desktopJsErrors += 1;
            if (desktopConsoleErrors.length < 5) desktopConsoleErrors.push(msg.text().slice(0, 120));
          }
        });
        desktopPage.on('requestfailed', (req) => {
          desktopFailedRequests += 1;
          if (desktopFailedUrls.length < 5) {
            desktopFailedUrls.push(`${req.url().slice(0, 80)} (${req.failure()?.errorText || 'failed'})`);
          }
        });

        const desktopStepStart = Date.now();
        emitProgress({
          auditId,
          slot: site.slot,
          stage: 'loading_website',
          message: `Loading ${site.url} on Desktop (1440×900)...`,
        });
        const { response, loadingTimeMs } = await navigateAndSettle(desktopPage, safeUrl);
        console.log(`[Playwright] Desktop nav done (${Date.now() - desktopStepStart}ms): ${safeUrl}`);
        const pageLoadFailed = !response || response.status() >= 400;

        emitProgress({
          auditId,
          slot: site.slot,
          stage: 'capturing_screenshots',
          message: `Capturing Desktop screenshot & Design DNA for ${site.developerLabel}...`,
          checks: { screenshots: 'running' },
        });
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
        desktopViewportMetrics = await inspectViewportGeometry(desktopPage, 'desktop', 'Desktop (1440×900)');
        const desktopBrokenImgUrls = await desktopPage.evaluate(() =>
          Array.from(document.querySelectorAll('img'))
            .filter((img) => !img.complete || img.naturalWidth === 0)
            .slice(0, 5)
            .map((img) => img.currentSrc || img.getAttribute('src') || '(no src)')
        );
        const desktopVitals = await collectVitalsFromPage(desktopPage, 'desktop', loadingTimeMs);
        designDna = await extractDesignDna(desktopPage);
        const desktopKeyboard = await runKeyboardAndSemanticAudit(desktopPage, 'desktop');

        // Laptop viewport check (1024x768)
        await desktopPage.setViewportSize(VIEWPORTS.laptop);
        await desktopPage.waitForTimeout(60);
        laptopViewportMetrics = await inspectViewportGeometry(desktopPage, 'laptop', 'Laptop (1024×768)');
        const laptopOverflowPx = laptopViewportMetrics.overflowPx ?? (await measureViewportOverflow(desktopPage));
        laptopBuffer = await desktopPage
          .screenshot({ type: 'png', fullPage: false, animations: 'disabled', timeout: 4500 })
          .catch(() => null);

        // Tablet independent viewport check (768x1024)
        await desktopPage.setViewportSize(VIEWPORTS.tablet);
        await desktopPage.waitForTimeout(80);
        tabletViewportMetrics = await inspectViewportGeometry(desktopPage, 'tablet', 'Tablet (768×1024)');
        const tabletOverflowPx = tabletViewportMetrics.overflowPx ?? (await measureViewportOverflow(desktopPage));
        const tabletAxe = await analyzeAxeOnPage(desktopPage, 'tablet', minimalScreenshots ? 6000 : 8000);
        const tabletVitals = await collectVitalsFromPage(desktopPage, 'tablet', loadingTimeMs);
        tabletBuffer = await desktopPage
          .screenshot({ type: 'png', fullPage: false, animations: 'disabled', timeout: 4500 })
          .catch(() => null);

        const tabletIssues = [];
        if (tabletOverflowPx > 0) tabletIssues.push(`Tablet horizontal overflow (${tabletOverflowPx}px @768px)`);
        if (tabletViewportMetrics.brokenNav) tabletIssues.push('Tablet navigation layout wrapping or missing menu toggle');
        if ((tabletViewportMetrics.overlappingComponents ?? 0) > 0) {
          tabletIssues.push(`Overlapping interactive components on Tablet (${tabletViewportMetrics.overlappingComponents})`);
        }
        if ((tabletViewportMetrics.smallTouchTargets ?? 0) > 0) {
          tabletIssues.push(`Small touch targets on Tablet (${tabletViewportMetrics.smallTouchTargets})`);
        }
        if ((tabletViewportMetrics.smallFontCount ?? 0) > 0) {
          tabletIssues.push(`Small text (<12px) on Tablet (${tabletViewportMetrics.smallFontCount})`);
        }

        const tabletRespPenalty =
          (dom.metaViewportPresent ? 0 : 20) +
          Math.min(40, tabletOverflowPx * 0.6) +
          Math.min(20, (tabletViewportMetrics.layoutBreaks ?? 0) * 4) +
          Math.min(15, (tabletViewportMetrics.offscreenControls ?? 0) * 5);
        const tabletResponsiveScore = Math.round(Math.max(0, Math.min(100, 100 - tabletRespPenalty)));
        const tabletLayoutScore = Math.round(
          Math.max(
            0,
            Math.min(
              100,
              (dom.hasNavLandmark ? 20 : 8) +
                (dom.hasMainLandmark ? 20 : 8) +
                (dom.hasFooterLandmark ? 15 : 6) +
                (tabletOverflowPx === 0 ? 25 : 5) +
                ((tabletViewportMetrics.layoutBreaks ?? 0) === 0 ? 10 : 0) +
                ((tabletViewportMetrics.overlappingComponents ?? 0) === 0 ? 10 : 0) -
                Math.min(20, (tabletViewportMetrics.overlappingComponents ?? 0) * 5)
            )
          )
        );
        const tabletNavScore = Math.round(
          Math.max(
            0,
            Math.min(
              100,
              (dom.hasNavLandmark ? 35 : 10) +
                (dom.navLinksCount >= 1 ? 30 : 0) +
                (dom.interactiveControlsCount >= 3 ? 35 : 15) -
                (tabletViewportMetrics.brokenNav ? 25 : 0) -
                Math.min(20, (tabletViewportMetrics.smallTouchTargets ?? 0) * 2)
            )
          )
        );

        tabletResult = {
          tested: true,
          viewport: '768x1024',
          loadingTimeMs,
          issues: tabletIssues,
          responsiveness: {
            tabletOverflowPx,
            laptopOverflowPx,
            offscreenControls: tabletViewportMetrics.offscreenControls ?? 0,
            layoutBreaks: tabletViewportMetrics.layoutBreaks ?? 0,
            metaViewportPresent: dom.metaViewportPresent,
            responsiveScore: tabletResponsiveScore,
          },
          navigation: {
            navLinksCount: dom.navLinksCount,
            interactiveControlsCount: dom.interactiveControlsCount,
            hasNavLandmark: dom.hasNavLandmark,
            brokenResponsiveNav: Boolean(tabletViewportMetrics.brokenNav),
            smallTouchTargets: tabletViewportMetrics.smallTouchTargets ?? 0,
            navigationScore: tabletNavScore,
          },
          layout: {
            hasNavLandmark: dom.hasNavLandmark,
            hasMainLandmark: dom.hasMainLandmark,
            hasFooterLandmark: dom.hasFooterLandmark,
            overlappingComponents: tabletViewportMetrics.overlappingComponents ?? 0,
            smallFontCount: tabletViewportMetrics.smallFontCount ?? 0,
            layoutConsistencyScore: tabletLayoutScore,
          },
          stability: {
            jsErrors: desktopJsErrors,
            brokenImages: dom.brokenImages,
            failedRequests: desktopFailedRequests,
            pageLoadFailed,
            stabilityScore: Math.round(
              Math.max(
                0,
                Math.min(
                  100,
                  100 -
                    (pageLoadFailed ? 45 : 0) -
                    Math.min(30, desktopJsErrors * 6) -
                    Math.min(30, dom.brokenImages * 10) -
                    Math.min(20, desktopFailedRequests * 4)
                )
              )
            ),
          },
          lighthouse: tabletVitals,
          axe: tabletAxe,
        };

        // Restore desktop viewport for accurate axe + journey evaluation
        await desktopPage.setViewportSize(VIEWPORTS.desktop);
        emitProgress({
          auditId,
          slot: site.slot,
          stage: 'accessibility_testing',
          message: `Running Desktop axe-core accessibility & keyboard audit on ${site.developerLabel}...`,
          viewports: {
            desktop: 'passed',
            laptop: laptopViewportMetrics.tested ? 'passed' : 'failed',
            tablet: tabletViewportMetrics.tested ? 'passed' : 'failed',
          },
          checks: { accessibility: 'running', performance: 'passed' },
        });
        const [brokenLinkRes, desktopAxe] = await Promise.all([
          sampleBrokenLinks(desktopPage, linkCache),
          analyzeAxeOnPage(desktopPage, 'desktop', minimalScreenshots ? 10000 : 12000),
        ]);
        const brokenLinks = brokenLinkRes.count;

        emitProgress({
          auditId,
          slot: site.slot,
          stage: 'ux_journey_testing',
          message: `Simulating Desktop UX journeys (navigation, CTAs, search, forms) on ${site.developerLabel}...`,
          checks: { uxJourneys: 'running' },
        });
        desktopJourney = await runUxJourneyTests(desktopPage, safeUrl, {
          auditId,
          slot: site.slot,
          device: 'desktop',
          uploadScreenshotFn: auditRepository.uploadScreenshot.bind(auditRepository),
          captureScreenshots: !minimalScreenshots,
        });
        emitProgress({
          auditId,
          slot: site.slot,
          stage: 'responsive_analysis',
          message: `Desktop checks done; preparing Mobile (390×844) & Small Mobile (360×800) browser...`,
          uxStats: {
            passed: desktopJourney.passedCount || 0,
            failed: desktopJourney.failedCount || 0,
            pending: 2,
          },
        });
        console.log(`[Playwright] Desktop dom/axe/journey done (${Date.now() - desktopStepStart}ms): ${safeUrl}`);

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
            consoleErrorSamples: desktopConsoleErrors,
            failedRequestUrls: desktopFailedUrls,
            brokenImageUrls: desktopBrokenImgUrls,
            brokenLinkUrls: brokenLinkRes.urls,
            stabilityScore,
          },
          keyboard: desktopKeyboard,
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
  const mobileConsoleErrors = [];
  const mobileFailedUrls = [];

  console.log(`[Playwright] Mobile capture start: ${safeUrl}`);
  const mobileBrowser = await launchChromiumBrowser();
  try {
    const mobileCtx = await createSafeContext(mobileBrowser, VIEWPORTS.mobile, true, hostCache);
    try {
        const mobilePage = await mobileCtx.newPage();
        mobilePage.setDefaultTimeout(env.browserTimeoutMs);
        await installVitalsObserver(mobilePage);

        mobilePage.on('pageerror', (err) => {
          mobileJsErrors += 1;
          if (mobileConsoleErrors.length < 5) mobileConsoleErrors.push(err?.message || 'Page error');
        });
        mobilePage.on('console', (msg) => {
          if (msg.type() === 'error') {
            mobileJsErrors += 1;
            if (mobileConsoleErrors.length < 5) mobileConsoleErrors.push(msg.text().slice(0, 120));
          }
        });
        mobilePage.on('requestfailed', (req) => {
          mobileFailedRequests += 1;
          if (mobileFailedUrls.length < 5) {
            mobileFailedUrls.push(`${req.url().slice(0, 80)} (${req.failure()?.errorText || 'failed'})`);
          }
        });

        const mobileStepStart = Date.now();
        const { response, loadingTimeMs } = await navigateAndSettle(mobilePage, safeUrl);
        console.log(`[Playwright] Mobile nav done (${Date.now() - mobileStepStart}ms): ${safeUrl}`);
        const pageLoadFailed = !response || response.status() >= 400;

        mobileBuffer = await mobilePage
          .screenshot({ type: 'png', fullPage: false, animations: 'disabled', timeout: 6000 })
          .catch(() => null);
        const dom = await inspectMobileDom(mobilePage);
        mobileViewportMetrics = await inspectViewportGeometry(mobilePage, 'mobile', 'Mobile (390×844)');
        const mobileBrokenImgUrls = await mobilePage.evaluate(() =>
          Array.from(document.querySelectorAll('img'))
            .filter((img) => !img.complete || img.naturalWidth === 0)
            .slice(0, 5)
            .map((img) => img.currentSrc || img.getAttribute('src') || '(no src)')
        );
        const mobileVitals = await collectVitalsFromPage(mobilePage, 'mobile', loadingTimeMs);
        const mobileKeyboard = await runKeyboardAndSemanticAudit(mobilePage, 'mobile');
        const touchCheck = await testMobileTouchInteraction(mobilePage);

        // Small mobile viewport check (360x800)
        await mobilePage.setViewportSize(VIEWPORTS.smallMobile);
        await mobilePage.waitForTimeout(60);
        smallMobileViewportMetrics = await inspectViewportGeometry(mobilePage, 'smallMobile', 'Small Mobile (360×800)');
        const smallMobileOverflowPx =
          smallMobileViewportMetrics.overflowPx ?? (await measureViewportOverflow(mobilePage));
        smallMobileBuffer = await mobilePage
          .screenshot({ type: 'png', fullPage: false, animations: 'disabled', timeout: 4500 })
          .catch(() => null);

        await mobilePage.setViewportSize(VIEWPORTS.mobile);
        emitProgress({
          auditId,
          slot: site.slot,
          stage: 'responsive_analysis',
          message: `Testing Mobile (390×844) & Small Mobile (360×800) responsive geometry & accessibility...`,
          viewports: {
            mobile: 'running',
            smallMobile: smallMobileViewportMetrics.tested ? 'passed' : 'failed',
          },
        });
        const [brokenLinkRes, mobileAxe] = await Promise.all([
          sampleBrokenLinks(mobilePage, linkCache),
          analyzeAxeOnPage(mobilePage, 'mobile', minimalScreenshots ? 10000 : 12000),
        ]);
        const brokenLinks = brokenLinkRes.count;

        emitProgress({
          auditId,
          slot: site.slot,
          stage: 'ux_journey_testing',
          message: `Simulating Mobile touch & form journeys on ${site.developerLabel}...`,
        });
        mobileJourney = await runUxJourneyTests(mobilePage, safeUrl, {
          auditId,
          slot: site.slot,
          device: 'mobile',
          uploadScreenshotFn: auditRepository.uploadScreenshot.bind(auditRepository),
          captureScreenshots: !minimalScreenshots,
        });
        emitProgress({
          auditId,
          slot: site.slot,
          stage: 'performance_testing',
          message: `Mobile browser checks finished for ${site.developerLabel}. Compiling metrics...`,
          viewports: { mobile: 'passed' },
          checks: { screenshots: 'passed', uxJourneys: 'passed', accessibility: 'passed' },
          uxStats: {
            passed: (desktopJourney.passedCount || 0) + (mobileJourney.passedCount || 0),
            failed: (desktopJourney.failedCount || 0) + (mobileJourney.failedCount || 0),
            pending: 0,
          },
        });
        console.log(`[Playwright] Mobile dom/axe/journey done (${Date.now() - mobileStepStart}ms): ${safeUrl}`);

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
            consoleErrorSamples: mobileConsoleErrors,
            failedRequestUrls: mobileFailedUrls,
            brokenImageUrls: mobileBrokenImgUrls,
            brokenLinkUrls: brokenLinkRes.urls,
            stabilityScore,
          },
          keyboard: mobileKeyboard,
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

  const screenshots = {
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
  };

  const viewports = {
    desktop: { ...desktopViewportMetrics, screenshotUrl: desktopUrl },
    laptop: { ...laptopViewportMetrics, screenshotUrl: laptopUrl },
    tablet: { ...tabletViewportMetrics, screenshotUrl: tabletUrl },
    mobile: { ...mobileViewportMetrics, screenshotUrl: mobileUrl },
    smallMobile: { ...smallMobileViewportMetrics, screenshotUrl: smallMobileUrl },
  };

  const uxJourneys = {
    desktop: desktopJourney,
    mobile: mobileJourney,
    overallCompletionRate: (() => {
      const rates = [desktopJourney?.taskCompletionRate, mobileJourney?.taskCompletionRate].filter(
        (r) => typeof r === 'number'
      );
      return rates.length > 0 ? Math.round(rates.reduce((a, b) => a + b, 0) / rates.length) : null;
    })(),
  };

  const bugReport = buildStructuredBugs({
    site,
    desktop: desktopResult,
    mobile: mobileResult,
    tablet: tabletResult,
    viewports,
    uxJourneys,
    screenshots,
  });

  return {
    screenshots,
    buffers: {
      desktopBuffer,
      mobileBuffer,
    },
    desktop: desktopResult,
    mobile: mobileResult,
    tablet: {
      ...tabletResult,
      overflowPx: tabletResult?.responsiveness?.tabletOverflowPx ?? desktopResult?.responsiveness?.tabletOverflowPx ?? null,
      laptopOverflowPx: desktopResult?.responsiveness?.laptopOverflowPx ?? null,
      screenshotUrl: tabletUrl,
      laptopScreenshotUrl: laptopUrl,
    },
    viewports,
    designDna,
    uxJourneys,
    bugReport,
    visualHotspots: {
      desktop: desktopViewportMetrics?.hotspots || [],
      mobile: mobileViewportMetrics?.hotspots || [],
      tablet: tabletViewportMetrics?.hotspots || [],
    },
  };
}
