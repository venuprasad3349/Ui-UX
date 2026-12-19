export const WCAG_AUTOMATED_DISCLAIMER =
  'Automated axe-core and Playwright keyboard checks validate deterministic rules (color contrast, labels, alt text, semantic landmarks, heading hierarchy, tab stops, and focus visibility). Automated testing covers roughly 30–57% of WCAG 2.1/2.2 AA criteria and does not constitute a complete manual WCAG compliance certification.';

export async function runKeyboardAndSemanticAudit(page, device = 'desktop') {
  try {
    // 1. Semantic HTML & skip-link inspection
    const semantic = await page.evaluate(() => {
      const hasLang = Boolean((document.documentElement?.getAttribute('lang') || '').trim());
      const hasTitle = Boolean((document.title || '').trim());
      const landmarks = {
        header: document.querySelectorAll('header, [role="banner"]').length,
        nav: document.querySelectorAll('nav, [role="navigation"]').length,
        main: document.querySelectorAll('main, [role="main"]').length,
        footer: document.querySelectorAll('footer, [role="contentinfo"]').length,
      };
      const h1Count = document.querySelectorAll('h1').length;
      const headings = Array.from(document.querySelectorAll('h1, h2, h3, h4, h5, h6'))
        .slice(0, 40)
        .map((h) => Number(h.tagName.slice(1)));
      let skippedHeadingLevels = 0;
      for (let i = 1; i < headings.length; i += 1) {
        if (headings[i] - headings[i - 1] > 1) skippedHeadingLevels += 1;
      }

      const skipLink = Array.from(document.querySelectorAll('a[href^="#"]')).find((a) =>
        /skip|main|content/i.test((a.innerText || a.getAttribute('aria-label') || '').trim())
      );

      const positiveTabindexCount = Array.from(document.querySelectorAll('[tabindex]')).filter((el) => {
        const val = Number(el.getAttribute('tabindex'));
        return !Number.isNaN(val) && val > 0;
      }).length;

      return {
        hasLang,
        hasTitle,
        landmarks,
        h1Count,
        skippedHeadingLevels,
        hasSkipLink: Boolean(skipLink),
        positiveTabindexCount,
      };
    });

    // 2. Real Tab-key navigation & focus visibility check (up to 8 Tab presses)
    await page.evaluate(() => {
      if (document.activeElement && typeof document.activeElement.blur === 'function') {
        document.activeElement.blur();
      }
      document.body?.focus?.();
    }).catch(() => {});

    const tabStops = [];
    const seenKeys = new Set();
    let visibleFocusCount = 0;
    let consecutiveSame = 0;
    let prevKey = null;

    for (let i = 0; i < 8; i += 1) {
      await page.keyboard.press('Tab').catch(() => {});
      await page.waitForTimeout(45);
      const info = await page.evaluate(() => {
        const el = document.activeElement;
        if (!el || el === document.body || el === document.documentElement) {
          return null;
        }
        const st = getComputedStyle(el);
        const outlineW = parseFloat(st.outlineWidth) || 0;
        const hasOutline = st.outlineStyle !== 'none' && outlineW > 0;
        const hasBoxShadow = Boolean(st.boxShadow && st.boxShadow !== 'none');
        const hasFocusIndicator = hasOutline || hasBoxShadow;
        const text = (el.innerText || el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.tagName)
          .trim()
          .replace(/\s+/g, ' ')
          .slice(0, 40);
        const rect = el.getBoundingClientRect();
        return {
          tag: el.tagName.toLowerCase(),
          text,
          hasFocusIndicator,
          outline: hasOutline ? `${st.outlineWidth} ${st.outlineStyle}` : 'none',
          boxShadow: hasBoxShadow ? 'present' : 'none',
          key: `${el.tagName}:${Math.round(rect.left)}:${Math.round(rect.top)}:${text}`,
        };
      });

      if (!info) continue;
      tabStops.push({
        step: i + 1,
        tag: info.tag,
        label: info.text,
        hasFocusIndicator: info.hasFocusIndicator,
      });
      if (info.hasFocusIndicator) visibleFocusCount += 1;
      seenKeys.add(info.key);
      if (prevKey === info.key) consecutiveSame += 1;
      else consecutiveSame = 0;
      prevKey = info.key;
    }

    const focusStopsTested = tabStops.length;
    const distinctFocusableCount = seenKeys.size;
    const hasFocusTrap = focusStopsTested >= 4 && consecutiveSame >= 3;
    const focusVisibilityRate =
      focusStopsTested > 0 ? Math.round((visibleFocusCount / focusStopsTested) * 100) : null;

    const issues = [];
    if (!semantic.hasLang) issues.push('Missing lang attribute on <html>');
    if (semantic.landmarks.main === 0) issues.push('Missing <main> semantic landmark');
    if (semantic.h1Count === 0) issues.push('Page is missing a primary <h1> heading');
    if (semantic.skippedHeadingLevels > 0) issues.push(`Skipped heading levels detected (${semantic.skippedHeadingLevels})`);
    if (semantic.positiveTabindexCount > 0) issues.push(`Positive tabindex values disrupt natural focus order (${semantic.positiveTabindexCount})`);
    if (focusStopsTested === 0) issues.push('Tab navigation did not reach any focusable interactive elements');
    else if (focusVisibilityRate !== null && focusVisibilityRate < 60) {
      issues.push(`Low keyboard focus indicator visibility (${focusVisibilityRate}% of sampled tab stops)`);
    }
    if (hasFocusTrap) issues.push('Potential keyboard focus trap detected during Tab sequence');

    const penalty =
      (semantic.hasLang ? 0 : 8) +
      (semantic.landmarks.main > 0 ? 0 : 8) +
      (semantic.h1Count > 0 ? 0 : 8) +
      Math.min(12, semantic.skippedHeadingLevels * 4) +
      Math.min(12, semantic.positiveTabindexCount * 4) +
      (focusStopsTested === 0 ? 25 : focusVisibilityRate !== null && focusVisibilityRate < 60 ? 15 : 0) +
      (hasFocusTrap ? 20 : 0);

    return {
      tested: true,
      device,
      focusStopsTested,
      distinctFocusableCount,
      visibleFocusCount,
      focusVisibilityRate,
      hasFocusTrap,
      hasSkipLink: semantic.hasSkipLink,
      tabStops,
      semanticHtml: semantic,
      keyboardScore: Math.round(Math.max(15, Math.min(100, 100 - penalty))),
      issues,
      wcagDisclaimer: WCAG_AUTOMATED_DISCLAIMER,
    };
  } catch (err) {
    return {
      tested: false,
      device,
      focusStopsTested: 0,
      focusVisibilityRate: null,
      keyboardScore: null,
      issues: [`Keyboard accessibility test failed: ${err.message}`],
      wcagDisclaimer: WCAG_AUTOMATED_DISCLAIMER,
    };
  }
}

