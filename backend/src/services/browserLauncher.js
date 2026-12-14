import fs from 'node:fs';
import { chromium } from 'playwright';

const SYSTEM_BROWSER_PATHS = [
  process.env.CHROME_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
].filter(Boolean);

export function findSystemBrowserExecutable() {
  for (const p of SYSTEM_BROWSER_PATHS) {
    if (fs.existsSync(p)) return p;
  }
  return chromium.executablePath();
}

export async function launchChromiumBrowser(extraArgs = []) {
  const baseArgs = [
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-dev-shm-usage',
    '--disable-gpu',
    '--disable-extensions',
    '--disable-background-networking',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-features=Translate,BackForwardCache,AcceptCHFrame,MediaRouter,OptimizationHints',
    '--mute-audio',
    '--no-first-run',
    '--no-zygote',
    '--disable-breakpad',
    '--disable-component-update',
    '--disable-sync',
    '--disable-default-apps',
    '--disk-cache-size=1',
    '--media-cache-size=1',
    '--aggressive-cache-discard',
    '--renderer-process-limit=1',
    '--js-flags=--max-old-space-size=128',
    ...extraArgs,
  ];
  const strategies = [
    { channel: 'chrome', headless: true, args: baseArgs },
    { channel: 'msedge', headless: true, args: baseArgs },
    { headless: true, args: baseArgs },
  ];

  let lastErr;
  for (const opts of strategies) {
    try {
      return await chromium.launch(opts);
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr;
}

