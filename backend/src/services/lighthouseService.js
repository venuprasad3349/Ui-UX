import lighthouse from 'lighthouse';
import { launch as launchChrome } from 'chrome-launcher';
import { assertSafePublicUrl } from '../security/urlGuard.js';
import { findSystemBrowserExecutable } from './browserLauncher.js';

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

  return {
    performanceScore: perfScore,
    lcpMs: Math.round(audits['largest-contentful-paint']?.numericValue ?? 0),
    cls: Number((audits['cumulative-layout-shift']?.numericValue ?? 0).toFixed(3)),
    inpMs: Math.round(
      audits['interaction-to-next-paint']?.numericValue ??
        audits['max-potential-fid']?.numericValue ??
        0
    ),
    tbtMs: Math.round(audits['total-blocking-time']?.numericValue ?? 0),
    loadingTimeMs: Math.round(
      audits['interactive']?.numericValue ?? audits['speed-index']?.numericValue ?? 0
    ),
  };
}

export async function runDeviceLighthouseAudit(rawUrl, device = 'desktop') {
  const safeUrl = await assertSafePublicUrl(rawUrl);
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
      inpMs: Math.round((pass1.inpMs + pass2.inpMs) / 2),
      tbtMs: Math.round((pass1.tbtMs + pass2.tbtMs) / 2),
      loadingTimeMs: Math.round((pass1.loadingTimeMs + pass2.loadingTimeMs) / 2),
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
