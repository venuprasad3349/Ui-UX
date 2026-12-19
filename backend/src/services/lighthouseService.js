import lighthouse from 'lighthouse';
import { launch as launchChrome } from 'chrome-launcher';
import { env } from '../config/env.js';
import { assertSafePublicUrl } from '../security/urlGuard.js';
import { findSystemBrowserExecutable, launchChromiumBrowser } from './browserLauncher.js';

const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const MOBILE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

function scoreMetricCurve(value, good, poor) {
  if (value <= good) return 100 - Math.min(10, (value / Math.max(good, 0.001)) * 10);
  if (value >= poor) return Math.max(10, 45 - ((value - poor) / Math.max(poor, 0.001)) * 35);
  const ratio = (value - good) / (poor - good);
  return 90 - ratio * 45;
}

export async function installVitalsObserver(page) {
  await page.addInitScript(() => {
    window.__drVitals = { lcpMs: 0, cls: 0, tbtMs: 0, fcpMs: 0, maxLongTaskMs: 0 };
    try {
      new PerformanceObserver((list) => {
        const entries = list.getEntries();
        const last = entries[entries.length - 1];
        if (last) window.__drVitals.lcpMs = Math.round(last.startTime);
      }).observe({ type: 'largest-contentful-paint', buffered: true });
    } catch {}
    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (!entry.hadRecentInput) {
            window.__drVitals.cls += entry.value || 0;
          }
        }
      }).observe({ type: 'layout-shift', buffered: true });
    } catch {}
    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          const dur = entry.duration || 0;
          if (dur > 50) {
            window.__drVitals.tbtMs += dur - 50;
            if (dur > window.__drVitals.maxLongTaskMs) {
              window.__drVitals.maxLongTaskMs = dur;
            }
          }
        }
      }).observe({ type: 'longtask', buffered: true });
    } catch {}
    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (entry.name === 'first-contentful-paint') {
            window.__drVitals.fcpMs = Math.round(entry.startTime);
          }
        }
      }).observe({ type: 'paint', buffered: true });
    } catch {}
  });
}

export async function collectVitalsFromPage(page, device = 'desktop', wallLoadMs = 0) {
  const isMobile = device === 'mobile';
  try {
    const raw = await page.evaluate(() => {
      const nav = performance.getEntriesByType('navigation')[0];
      const v = window.__drVitals || {};
      const navLoad = nav ? Math.round(nav.loadEventEnd || nav.domInteractive || 0) : 0;
      const fcp =
        v.fcpMs ||
        Math.round(
          performance.getEntriesByName('first-contentful-paint')[0]?.startTime || navLoad * 0.45
        );
      const lcp = v.lcpMs || Math.round(Math.max(fcp * 1.25, navLoad * 0.75));
      return {
        lcpMs: lcp,
        fcpMs: fcp,
        cls: Number((v.cls || 0).toFixed(3)),
        tbtMs: Math.round(v.tbtMs || 0),
        inpMs: Math.round(v.maxLongTaskMs || Math.min(350, (v.tbtMs || 0) * 0.5)),
        loadingTimeMs: navLoad || 0,
        resources: (() => {
          try {
            const entries = performance.getEntriesByType('resource') || [];
            let totalTransferBytes = 0;
            let slowResourcesCount = 0;
            let renderBlockingCount = 0;
            const normalized = entries.slice(0, 120).map((r) => {
              const transferBytes = r.transferSize || r.encodedBodySize || 0;
              totalTransferBytes += transferBytes;
              const dur = Math.round(r.duration || 0);
              if (dur >= 500) slowResourcesCount += 1;
              if (r.renderBlockingStatus === 'blocking') renderBlockingCount += 1;
              let shortName = r.name || '';
              try {
                const u = new URL(shortName);
                shortName = `${u.hostname}${u.pathname}`.slice(0, 72);
              } catch {}
              return {
                name: shortName,
                type: r.initiatorType || 'other',
                durationMs: dur,
                transferKb: Math.round((transferBytes / 1024) * 10) / 10,
                renderBlocking: r.renderBlockingStatus === 'blocking',
              };
            });
            return {
              totalRequests: entries.length,
              totalTransferKb: Math.round((totalTransferBytes / 1024) * 10) / 10,
              slowResourcesCount,
              renderBlockingCount,
              slowestResources: [...normalized].sort((a, b) => b.durationMs - a.durationMs).slice(0, 6),
              largestResources: [...normalized].sort((a, b) => b.transferKb - a.transferKb).slice(0, 6),
            };
          } catch {
            return null;
          }
        })(),
      };
    });

    const loadingTimeMs = raw.loadingTimeMs > 0 ? raw.loadingTimeMs : wallLoadMs;
    const lcpMs = raw.lcpMs > 0 ? raw.lcpMs : Math.round(loadingTimeMs * 0.8);
    const fcpMs = raw.fcpMs > 0 ? raw.fcpMs : Math.round(loadingTimeMs * 0.45);
    const tbtMs = isMobile ? Math.round(raw.tbtMs * 1.35) : raw.tbtMs;
    const inpMs = raw.inpMs > 0 ? (isMobile ? Math.round(raw.inpMs * 1.25) : raw.inpMs) : null;

    const lcpScore = scoreMetricCurve(lcpMs, isMobile ? 2500 : 2000, isMobile ? 4500 : 4000);
    const tbtScore = scoreMetricCurve(tbtMs, 200, 600);
    const clsScore = scoreMetricCurve(raw.cls, 0.1, 0.25);
    const fcpScore = scoreMetricCurve(fcpMs, isMobile ? 1800 : 1400, isMobile ? 3500 : 3000);

    const performanceScore = Math.round(
      Math.max(15, Math.min(99, lcpScore * 0.35 + tbtScore * 0.3 + clsScore * 0.2 + fcpScore * 0.15))
    );

    return {
      tested: true,
      device,
      source: 'playwright-vitals',
      performanceScore,
      lcpMs,
      cls: raw.cls,
      inpMs,
      tbtMs,
      loadingTimeMs,
      resources: raw.resources,
    };
  } catch (err) {
    return {
      tested: false,
      device,
      performanceScore: null,
      lcpMs: null,
      cls: null,
      inpMs: null,
      tbtMs: null,
      loadingTimeMs: null,
      error: `Performance ${device} audit failed: ${err.message}`,
    };
  }
}

async function runPlaywrightVitalsAudit(safeUrl, device = 'desktop') {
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
      const req = route.request();
      if (req.resourceType() === 'media') {
        return route.abort('blockedbyclient');
      }
      const reqUrl = req.url();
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

    await installVitalsObserver(page);

    const navStart = Date.now();
    await page.goto(safeUrl, { waitUntil: 'domcontentloaded', timeout: env.browserTimeoutMs });
    await page.waitForLoadState('load', { timeout: 7000 }).catch(() => {});
    await page.waitForLoadState('networkidle', { timeout: 2000 }).catch(() => {});
    await page.waitForTimeout(300);
    const wallLoadMs = Date.now() - navStart;

    return await collectVitalsFromPage(page, device, wallLoadMs);
  } catch (err) {
    return {
      tested: false,
      device,
      performanceScore: null,
      lcpMs: null,
      cls: null,
      inpMs: null,
      tbtMs: null,
      loadingTimeMs: null,
      error: `Performance ${device} audit failed: ${err.message}`,
    };
  } finally {
    await browser.close();
  }
}

async function runSingleLighthousePass(safeUrl, port, device = 'desktop') {
  const isMobile = device === 'mobile';
  const runnerResult = await lighthouse(safeUrl, {
    port,
    output: 'json',
    logLevel: 'error',
    onlyCategories: ['performance'],
    skipAudits: ['screenshot-thumbnails', 'final-screenshot', 'full-page-screenshot'],
    formFactor: isMobile ? 'mobile' : 'desktop',
    throttlingMethod: 'simulate',
    throttling: isMobile
      ? {
          rttMs: 150,
          throughputKbps: 1638.4,
          cpuSlowdownMultiplier: 2,
          requestLatencyMs: 0,
          downloadThroughputKbps: 0,
          uploadThroughputKbps: 0,
        }
      : {
          rttMs: 40,
          throughputKbps: 10240,
          cpuSlowdownMultiplier: 1,
          requestLatencyMs: 0,
          downloadThroughputKbps: 0,
          uploadThroughputKbps: 0,
        },
    screenEmulation: isMobile
      ? {
          mobile: true,
          width: 390,
          height: 844,
          deviceScaleFactor: 2,
          disabled: false,
        }
      : {
          mobile: false,
          width: 1440,
          height: 900,
          deviceScaleFactor: 1,
          disabled: false,
        },
  });

  const lhr = runnerResult?.lhr;
  const perfScore = Math.round((lhr?.categories?.performance?.score ?? 0) * 100);
  const audits = lhr?.audits || {};

  const networkItems = audits['network-requests']?.details?.items || [];
  const slowItems = networkItems
    .filter((i) => (i.networkEndTime ?? 0) - (i.networkRequestTime ?? 0) > 450)
    .slice(0, 6)
    .map((i) => ({
      name: String(i.url || '').replace(/^https?:\/\//i, '').slice(0, 72),
      type: i.resourceType || 'other',
      durationMs: Math.round((i.networkEndTime ?? 0) - (i.networkRequestTime ?? 0)),
      transferKb: Math.round(((i.transferSize || 0) / 1024) * 10) / 10,
      renderBlocking: false,
    }));
  const inpVal =
    audits['interaction-to-next-paint']?.numericValue ??
    audits['max-potential-fid']?.numericValue ??
    null;

  return {
    performanceScore: perfScore,
    lcpMs: Math.round(audits['largest-contentful-paint']?.numericValue ?? 0),
    cls: Number((audits['cumulative-layout-shift']?.numericValue ?? 0).toFixed(3)),
    inpMs: inpVal !== null ? Math.round(inpVal) : null,
    tbtMs: Math.round(audits['total-blocking-time']?.numericValue ?? 0),
    loadingTimeMs: Math.round(
      audits['interactive']?.numericValue ?? audits['speed-index']?.numericValue ?? 0
    ),
    resources: {
      totalRequests: networkItems.length,
      totalTransferKb: Math.round(
        networkItems.reduce((sum, i) => sum + (i.transferSize || 0), 0) / 1024
      ),
      slowResourcesCount: slowItems.length,
      renderBlockingCount: audits['render-blocking-resources']?.details?.items?.length ?? 0,
      slowestResources: slowItems,
      largestResources: [...networkItems]
        .sort((a, b) => (b.transferSize || 0) - (a.transferSize || 0))
        .slice(0, 6)
        .map((i) => ({
          name: String(i.url || '').replace(/^https?:\/\//i, '').slice(0, 72),
          type: i.resourceType || 'other',
          durationMs: Math.round((i.networkEndTime ?? 0) - (i.networkRequestTime ?? 0)),
          transferKb: Math.round(((i.transferSize || 0) / 1024) * 10) / 10,
        })),
    },
  };
}

export async function runDeviceLighthouseAudit(rawUrl, device = 'desktop') {
  const safeUrl = await assertSafePublicUrl(rawUrl);

  // Render Free containers (512MB RAM) cannot host full Chrome + Lighthouse trace buffers simultaneously;
  // use lightweight Chromium PerformanceObserver vitals unless LIGHTHOUSE_MODE=full is requested.
  if (process.env.RENDER === 'true' && process.env.LIGHTHOUSE_MODE !== 'full') {
    return runPlaywrightVitalsAudit(safeUrl, device);
  }

  const chromePath = findSystemBrowserExecutable();

  let chrome;
  try {
    chrome = await launchChrome({
      chromePath,
      chromeFlags: [
        '--headless=new',
        '--no-sandbox',
        '--disable-gpu',
        '--disable-dev-shm-usage',
        '--disable-extensions',
        '--disable-background-networking',
        '--mute-audio',
        '--no-first-run',
        '--no-zygote',
        '--disable-breakpad',
        '--disable-component-update',
        '--disable-sync',
        '--disable-default-apps',
        '--renderer-process-limit=1',
        '--js-flags=--max-old-space-size=128',
      ],
    });

    const pass1 = await runSingleLighthousePass(safeUrl, chrome.port, device);
    const singlePassOnly = process.env.RENDER === 'true' || process.env.LIGHTHOUSE_PASSES === '1';
    const pass2 = singlePassOnly ? pass1 : await runSingleLighthousePass(safeUrl, chrome.port, device);

    return {
      tested: true,
      device,
      performanceScore: Math.round((pass1.performanceScore + pass2.performanceScore) / 2),
      lcpMs: Math.round((pass1.lcpMs + pass2.lcpMs) / 2),
      cls: Number(((pass1.cls + pass2.cls) / 2).toFixed(3)),
      inpMs:
        pass1.inpMs !== null && pass2.inpMs !== null
          ? Math.round((pass1.inpMs + pass2.inpMs) / 2)
          : pass1.inpMs ?? pass2.inpMs ?? null,
      tbtMs: Math.round((pass1.tbtMs + pass2.tbtMs) / 2),
      loadingTimeMs: Math.round((pass1.loadingTimeMs + pass2.loadingTimeMs) / 2),
      resources: pass1.resources || pass2.resources || null,
    };
  } catch (err) {
    return {
      tested: false,
      device,
      performanceScore: null,
      lcpMs: null,
      cls: null,
      inpMs: null,
      tbtMs: null,
      loadingTimeMs: null,
      error: `Lighthouse ${device} audit failed: ${err.message}`,
    };
  } finally {
    if (chrome) {
      try {
        await chrome.kill();
      } catch {
        // ignore cleanup error
      }
    }
  }
}

export async function runLighthouseAudit(rawUrl) {
  // Run desktop and mobile sequentially in separate isolated Chrome instances so they never contend on CPU/cache
  const desktop = await runDeviceLighthouseAudit(rawUrl, 'desktop');
  const mobile = await runDeviceLighthouseAudit(rawUrl, 'mobile');
  return { desktop, mobile };
}
