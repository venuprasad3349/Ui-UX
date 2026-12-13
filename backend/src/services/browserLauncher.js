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
  const baseArgs = ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', ...extraArgs];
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

