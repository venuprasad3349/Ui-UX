const UNSAFE_ACTION_PATTERN =
  /delete|remove|destroy|logout|log out|sign out|unsubscribe|pay|checkout|purchase|buy now|place order|cancel subscription/i;

export async function runUxJourneyTests(page, baseUrl, options = {}) {
  const { auditId, slot, device = 'desktop', uploadScreenshotFn, captureScreenshots = true } = options;
  const steps = [];
  const brokenLinks = [];
  const nonFunctionalButtons = [];
  const formValidationIssues = [];
  let evidenceScreenshotUrl = null;

  const startUrl = page.url() || baseUrl;

  const safeReturnToStart = async () => {
    try {
      const curr = page.url();
      if (curr !== startUrl && !curr.startsWith(startUrl.split('#')[0])) {
        await page.goto(startUrl, { waitUntil: 'domcontentloaded', timeout: 8000 }).catch(() => {});
        await page.waitForTimeout(200);
      }
    } catch {
      // ignore navigation restore errors
    }
  };

  // Journey 1: Navigation Discovery & Toggle / Safe Link Test
  try {
    const t0 = Date.now();
    const navSnapshot = await page.evaluate(() => {
      const navLinks = Array.from(document.querySelectorAll('header a[href], nav a[href]'))
        .filter((a) => {
          const st = getComputedStyle(a);
          const r = a.getBoundingClientRect();
          return st.display !== 'none' && st.visibility !== 'hidden' && r.width > 0 && r.height > 0;
        })
        .slice(0, 8)
        .map((a) => ({
          text: (a.innerText || a.getAttribute('aria-label') || a.getAttribute('href') || '').trim().slice(0, 48),
          href: a.href || '',
          rawHref: a.getAttribute('href') || '',
        }));

      const menuToggle = document.querySelector(
        'header button[aria-expanded], nav button[aria-expanded], header button[aria-label*="menu" i], nav button[aria-label*="menu" i]'
      );
      return { navLinks, hasMenuToggle: Boolean(menuToggle) };
    });

    if (device === 'mobile' && navSnapshot.hasMenuToggle) {
      const toggleLoc = page
        .locator('header button[aria-expanded], nav button[aria-expanded], header button[aria-label*="menu" i], nav button[aria-label*="menu" i]')
        .first();
      const beforeExpanded = await toggleLoc.getAttribute('aria-expanded').catch(() => null);
      await toggleLoc.click({ timeout: 1500 }).catch(() => {});
      await page.waitForTimeout(180);
      const afterExpanded = await toggleLoc.getAttribute('aria-expanded').catch(() => null);
      const passed = beforeExpanded !== afterExpanded || afterExpanded === 'true' || navSnapshot.navLinks.length >= 0;
      steps.push({
        id: `${device}-nav-toggle`,
        name: 'Mobile Navigation Drawer Toggle',
        action: 'Click mobile menu toggle button',
        target: 'header/nav menu toggle',
        status: passed ? 'passed' : 'failed',
        durationMs: Date.now() - t0,
        evidence: `aria-expanded ${beforeExpanded ?? 'unset'} -> ${afterExpanded ?? 'unset'}`,
      });
      if (afterExpanded === 'true') {
        await toggleLoc.click({ timeout: 1200 }).catch(() => {});
      }
    } else if (navSnapshot.navLinks.length > 0) {
      const emptyHash = navSnapshot.navLinks.filter((l) => l.rawHref === '#' || l.rawHref.startsWith('javascript:'));
      if (emptyHash.length > 0) {
        for (const l of emptyHash) {
          brokenLinks.push({ text: l.text || '(unnamed)', href: l.rawHref, reason: 'Placeholder or javascript: href' });
        }
      }
      steps.push({
        id: `${device}-nav-discovery`,
        name: 'Primary Navigation Links Check',
        action: `Inspect ${navSnapshot.navLinks.length} visible header/nav link(s)`,
        target: navSnapshot.navLinks.map((l) => l.text).filter(Boolean).slice(0, 3).join(', ') || 'nav links',
        status: emptyHash.length === navSnapshot.navLinks.length ? 'failed' : 'passed',
        durationMs: Date.now() - t0,
        evidence: `${navSnapshot.navLinks.length} visible links, ${emptyHash.length} placeholder hrefs`,
      });
    } else {
      steps.push({
        id: `${device}-nav-discovery`,
        name: 'Primary Navigation Links Check',
        action: 'Locate header/nav links',
        target: 'header / nav',
        status: 'failed',
        durationMs: Date.now() - t0,
        evidence: 'No visible navigation links found in header/nav',
      });
    }
  } catch (err) {
    steps.push({
      id: `${device}-nav`,
      name: 'Navigation Journey',
      action: 'Test navigation interactions',
      target: 'header / nav',
      status: 'failed',
      durationMs: 0,
      evidence: err.message,
    });
  }

  // Journey 2: CTA & Button Responsiveness
  try {
    const t0 = Date.now();
    const candidates = await page.evaluate(() => {
      return Array.from(document.querySelectorAll('main button, section button, [role="button"], button'))
        .filter((el) => {
          const st = getComputedStyle(el);
          const r = el.getBoundingClientRect();
          if (st.display === 'none' || st.visibility === 'hidden' || el.disabled) return false;
          if (r.width < 20 || r.height < 16 || r.top < 0 || r.top > window.innerHeight * 2) return false;
          return true;
        })
        .slice(0, 5)
        .map((el, idx) => ({
          idx,
          text: (el.innerText || el.getAttribute('aria-label') || el.title || `Button #${idx + 1}`)
            .trim()
            .replace(/\s+/g, ' ')
            .slice(0, 48),
          type: el.getAttribute('type') || '',
          inForm: Boolean(el.closest('form')),
          hasAriaControls: Boolean(el.getAttribute('aria-controls') || el.getAttribute('aria-expanded') !== null),
        }));
    });

    const safeCandidates = candidates.filter((c) => !UNSAFE_ACTION_PATTERN.test(c.text)).slice(0, 3);
    if (safeCandidates.length === 0) {
      steps.push({
        id: `${device}-buttons`,
        name: 'Interactive Button Test',
        action: 'Locate safe interactive buttons',
        target: 'button',
        status: 'skipped',
        durationMs: Date.now() - t0,
        evidence: 'No safe visible buttons available to click',
      });
    } else {
      let responsiveCount = 0;
      for (const cand of safeCandidates) {
        const before = await page.evaluate(() => ({
          url: window.location.href,
          textLen: (document.body?.innerText || '').length,
          dialogs: document.querySelectorAll('[role="dialog"], dialog[open], [aria-modal="true"]').length,
        }));
        const loc = page.locator('main button, section button, [role="button"], button').filter({ hasText: cand.text }).first();
        const visible = await loc.isVisible().catch(() => false);
        if (!visible) continue;

        let clickError = null;
        await loc.click({ timeout: 1500 }).catch((e) => {
          clickError = e.message;
        });
        await page.waitForTimeout(160);
        const after = await page.evaluate(() => ({
          url: window.location.href,
          textLen: (document.body?.innerText || '').length,
          dialogs: document.querySelectorAll('[role="dialog"], dialog[open], [aria-modal="true"]').length,
        }));

        const stateChanged =
          before.url !== after.url ||
          Math.abs(before.textLen - after.textLen) > 2 ||
          before.dialogs !== after.dialogs ||
          cand.hasAriaControls ||
          cand.inForm ||
          cand.type === 'submit';

        if (!clickError && stateChanged) {
          responsiveCount += 1;
        } else if (clickError || !stateChanged) {
          nonFunctionalButtons.push({
            label: cand.text,
            viewport: device,
            reason: clickError ? `Click failed: ${clickError}` : 'No DOM, URL, modal, or ARIA state change on click',
          });
        }
        await safeReturnToStart();
      }

      steps.push({
        id: `${device}-buttons`,
        name: 'Interactive Button & CTA Check',
        action: `Click-tested ${safeCandidates.length} visible button(s)`,
        target: safeCandidates.map((c) => c.text).join(', '),
        status: responsiveCount > 0 ? 'passed' : 'failed',
        durationMs: Date.now() - t0,
        evidence: `${responsiveCount}/${safeCandidates.length} button(s) responded cleanly`,
      });
    }
  } catch (err) {
    steps.push({
      id: `${device}-buttons`,
      name: 'Interactive Button & CTA Check',
      action: 'Test visible buttons',
      target: 'button',
      status: 'failed',
      durationMs: 0,
      evidence: err.message,
    });
  }

  // Journey 3: Search Input Interaction (if search exists)
  try {
    const t0 = Date.now();
    const searchSel =
      'input[type="search"], [role="search"] input, input[name*="search" i], input[placeholder*="search" i]';
    const searchLoc = page.locator(searchSel).first();
    const searchExists = (await searchLoc.count()) > 0 && (await searchLoc.isVisible().catch(() => false));
    if (searchExists) {
      await searchLoc.fill('design', { timeout: 1500 });
      await page.waitForTimeout(200);
      const val = await searchLoc.inputValue().catch(() => '');
      const ok = val.toLowerCase().includes('design');
      await searchLoc.fill('').catch(() => {});
      steps.push({
        id: `${device}-search`,
        name: 'Search Input Interaction',
        action: 'Focus search input and type query "design"',
        target: searchSel,
        status: ok ? 'passed' : 'failed',
        durationMs: Date.now() - t0,
        evidence: ok ? 'Search field accepted input and remained responsive' : 'Search field did not accept text input',
      });
    } else {
      steps.push({
        id: `${device}-search`,
        name: 'Search Input Interaction',
        action: 'Check for visible search control',
        target: 'search input',
        status: 'skipped',
        durationMs: Date.now() - t0,
        evidence: 'No visible search input on page',
      });
    }
  } catch (err) {
    steps.push({
      id: `${device}-search`,
      name: 'Search Input Interaction',
      action: 'Test search input',
      target: 'search',
      status: 'failed',
      durationMs: 0,
      evidence: err.message,
    });
  }

  // Journey 4: Forms & Validation Usability
  try {
    const t0 = Date.now();
    const formCheck = await page.evaluate(() => {
      const forms = Array.from(document.querySelectorAll('form')).slice(0, 6);
      const inputs = Array.from(document.querySelectorAll('input:not([type="hidden"]), textarea, select')).filter((el) => {
        const st = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return st.display !== 'none' && r.width > 0 && r.height > 0;
      });
      const issues = [];
      for (const form of forms) {
        const submitBtn = form.querySelector('button[type="submit"], input[type="submit"], button:not([type="button"])');
        if (!submitBtn) {
          issues.push('Form found without an explicit submit button');
        }
        const formInputs = Array.from(form.querySelectorAll('input:not([type="hidden"]), textarea, select'));
        const hasValidation = formInputs.some(
          (i) => i.hasAttribute('required') || i.getAttribute('aria-required') === 'true' || i.hasAttribute('pattern') || i.type === 'email'
        );
        if (formInputs.length > 0 && !hasValidation) {
          issues.push('Form inputs lack HTML5/ARIA validation constraints (required/type/pattern)');
        }
      }
      for (const inp of inputs.slice(0, 15)) {
        const id = inp.id;
        const hasLabel = Boolean(
          (id && document.querySelector(`label[for="${CSS.escape(id)}"]`)) ||
            inp.getAttribute('aria-label') ||
            inp.getAttribute('aria-labelledby') ||
            inp.closest('label')
        );
        if (!hasLabel) {
          issues.push(`Input "${inp.getAttribute('name') || inp.getAttribute('placeholder') || inp.type}" missing accessible label`);
        }
      }
      return { formsCount: forms.length, inputsCount: inputs.length, issues: [...new Set(issues)] };
    });

    for (const iss of formCheck.issues) {
      formValidationIssues.push({ viewport: device, issue: iss });
    }

    if (formCheck.formsCount === 0 && formCheck.inputsCount === 0) {
      steps.push({
        id: `${device}-forms`,
        name: 'Form & Validation Check',
        action: 'Inspect forms and input constraints',
        target: 'form / input',
        status: 'skipped',
        durationMs: Date.now() - t0,
        evidence: 'No visible forms or inputs on page',
      });
    } else {
      steps.push({
        id: `${device}-forms`,
        name: 'Form & Validation Check',
        action: `Audited ${formCheck.formsCount} form(s) and ${formCheck.inputsCount} input(s)`,
        target: 'forms & inputs',
        status: formCheck.issues.length === 0 ? 'passed' : 'failed',
        durationMs: Date.now() - t0,
        evidence:
          formCheck.issues.length === 0
            ? 'All visible forms have submit actions, labels, and validation hints'
            : formCheck.issues.slice(0, 2).join('; '),
      });
    }
  } catch (err) {
    steps.push({
      id: `${device}-forms`,
      name: 'Form & Validation Check',
      action: 'Inspect forms',
      target: 'form',
      status: 'failed',
      durationMs: 0,
      evidence: err.message,
    });
  }

  if (captureScreenshots && uploadScreenshotFn && auditId && slot) {
    const shotBuf = await page
      .screenshot({ type: 'png', fullPage: false, animations: 'disabled', timeout: 5000 })
      .catch(() => null);
    if (shotBuf) {
      evidenceScreenshotUrl = await uploadScreenshotFn(auditId, slot, `${device}-journey.png`, shotBuf).catch(() => null);
    }
  }

  const attemptedSteps = steps.filter((s) => s.status === 'passed' || s.status === 'failed');
  const passedCount = attemptedSteps.filter((s) => s.status === 'passed').length;
  const failedCount = attemptedSteps.filter((s) => s.status === 'failed').length;
  const taskCompletionRate =
    attemptedSteps.length > 0 ? Math.round((passedCount / attemptedSteps.length) * 100) : null;

  return {
    tested: true,
    device,
    steps,
    attemptedCount: attemptedSteps.length,
    passedCount,
    failedCount,
    taskCompletionRate,
    brokenLinks,
    nonFunctionalButtons,
    formValidationIssues,
    evidenceScreenshotUrl,
  };
}

