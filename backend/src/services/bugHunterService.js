export function buildStructuredBugs({
  site = {},
  desktop = {},
  mobile = {},
  tablet = {},
  viewports = {},
  uxJourneys = {},
  screenshots = {},
}) {
  const bugs = [];
  let seq = 1;
  const pushBug = ({ severity, category, viewport, title, description, evidence, recommendation }) => {
    bugs.push({
      id: `bug-${site.slot || 'A'}-${seq++}`,
      severity,
      category,
      viewport,
      title,
      description,
      evidence,
      recommendation,
    });
  };

  // 1. Page load / HTTP errors
  for (const [vp, data] of Object.entries({ desktop, mobile, tablet })) {
    if (data?.stability?.pageLoadFailed) {
      pushBug({
        severity: 'Critical',
        category: 'Failed Network Request',
        viewport: vp,
        title: `${vp} primary document failed to load`,
        description: `Navigating to ${site.url} on ${vp} returned an HTTP error or empty response.`,
        evidence: data.error || `pageLoadFailed=true on ${vp}`,
        recommendation: 'Verify server availability, SSL configuration, and public routing for all user agents.',
      });
    }
  }

  // 2. Broken images with evidence URLs
  for (const [vp, data] of Object.entries({ desktop, mobile, tablet })) {
    const count = data?.stability?.brokenImages ?? 0;
    if (count > 0) {
      const sampleSrcs = data?.stability?.brokenImageUrls || [];
      pushBug({
        severity: count >= 3 ? 'High' : 'Medium',
        category: 'Broken Image',
        viewport: vp,
        title: `${count} broken or unloaded image(s) on ${vp}`,
        description: `Images rendered with naturalWidth === 0 or failed to decode.`,
        evidence: sampleSrcs.length > 0 ? sampleSrcs.slice(0, 3).join(', ') : `${count} broken <img> elements`,
        recommendation: 'Fix invalid image paths, enable eager loading for above-the-fold media, and serve valid fallbacks.',
      });
    }
  }

  // 3. Broken links
  const desktopBrokenLinks = desktop?.stability?.brokenLinks ?? 0;
  const mobileBrokenLinks = mobile?.stability?.brokenLinks ?? 0;
  const journeyBrokenLinks = [
    ...(uxJourneys?.desktop?.brokenLinks || []),
    ...(uxJourneys?.mobile?.brokenLinks || []),
  ];
  if (desktopBrokenLinks > 0 || mobileBrokenLinks > 0 || journeyBrokenLinks.length > 0) {
    const sampleHrefs = [
      ...(desktop?.stability?.brokenLinkUrls || []),
      ...journeyBrokenLinks.map((l) => `${l.text}: ${l.href}`),
    ];
    pushBug({
      severity: 'High',
      category: 'Broken Link',
      viewport: desktopBrokenLinks > 0 ? 'desktop' : 'mobile',
      title: `Broken or placeholder navigation links detected`,
      description: `Sampled links returned HTTP >= 400 errors or used non-navigable placeholder targets.`,
      evidence: sampleHrefs.slice(0, 3).join(' | ') || `${Math.max(desktopBrokenLinks, mobileBrokenLinks)} broken link(s)`,
      recommendation: 'Update broken href targets to valid routes and remove dead # or javascript:void placeholders.',
    });
  }

  // 4. Console & runtime JS errors
  for (const [vp, data] of Object.entries({ desktop, mobile, tablet })) {
    const jsErrs = data?.stability?.jsErrors ?? 0;
    if (jsErrs > 0) {
      const samples = data?.stability?.consoleErrorSamples || [];
      pushBug({
        severity: jsErrs >= 3 ? 'High' : 'Medium',
        category: 'Console Error',
        viewport: vp,
        title: `${jsErrs} JavaScript console/runtime error(s) on ${vp}`,
        description: `Unhandled exceptions or console.error events fired during page execution.`,
        evidence: samples.length > 0 ? samples.slice(0, 2).join(' | ') : `${jsErrs} console error event(s)`,
        recommendation: 'Resolve uncaught runtime exceptions and guard optional DOM/API references.',
      });
    }
  }

  // 5. Failed network requests
  for (const [vp, data] of Object.entries({ desktop, mobile })) {
    const failedReqs = data?.stability?.failedRequests ?? 0;
    if (failedReqs > 0) {
      const samples = data?.stability?.failedRequestUrls || [];
      pushBug({
        severity: failedReqs >= 4 ? 'High' : 'Medium',
        category: 'Failed Network Request',
        viewport: vp,
        title: `${failedReqs} failed network request(s) on ${vp}`,
        description: `Sub-resources (scripts, fonts, images, or API calls) failed to load cleanly.`,
        evidence: samples.length > 0 ? samples.slice(0, 3).join(', ') : `${failedReqs} failed request(s)`,
        recommendation: 'Audit third-party asset URLs, CORS headers, and missing static bundles.',
      });
    }
  }

  // 6. Layout Shifts (CLS)
  for (const [vp, data] of Object.entries({ desktop, mobile })) {
    const cls = data?.lighthouse?.cls;
    if (typeof cls === 'number' && cls > 0.1) {
      pushBug({
        severity: cls >= 0.25 ? 'High' : 'Medium',
        category: 'Layout Shift',
        viewport: vp,
        title: `Unexpected layout shift on ${vp} (CLS ${cls})`,
        description: `Cumulative Layout Shift exceeded the 0.10 Core Web Vitals threshold.`,
        evidence: `CLS = ${cls} (${vp} viewport)`,
        recommendation: 'Reserve explicit width/height aspect-ratio boxes on images, embeds, and webfont slots.',
      });
    }
  }

  // 7. Overflow across all 5 viewports
  const viewportChecks = [
    { key: 'desktop', label: 'Desktop (1440×900)', overflow: desktop?.responsiveness?.desktopOverflowPx ?? viewports?.desktop?.overflowPx, shot: screenshots?.desktopUrl },
    { key: 'laptop', label: 'Laptop (1024×768)', overflow: viewports?.laptop?.overflowPx ?? desktop?.responsiveness?.laptopOverflowPx, shot: screenshots?.laptopUrl },
    { key: 'tablet', label: 'Tablet (768×1024)', overflow: viewports?.tablet?.overflowPx ?? tablet?.responsiveness?.tabletOverflowPx, shot: screenshots?.tabletUrl },
    { key: 'mobile', label: 'Mobile (390×844)', overflow: mobile?.responsiveness?.mobileOverflowPx ?? viewports?.mobile?.overflowPx, shot: screenshots?.mobileUrl },
    { key: 'smallMobile', label: 'Small Mobile (360×800)', overflow: viewports?.smallMobile?.overflowPx ?? mobile?.responsiveness?.smallMobileOverflowPx, shot: screenshots?.smallMobileUrl },
  ];
  for (const vc of viewportChecks) {
    if (typeof vc.overflow === 'number' && vc.overflow > 0) {
      pushBug({
        severity: vc.overflow > 24 ? 'High' : 'Medium',
        category: 'Overflow',
        viewport: vc.key,
        title: `Horizontal overflow (${vc.overflow}px) at ${vc.label}`,
        description: `Document scrollWidth exceeds viewport clientWidth, forcing sideways scrolling.`,
        evidence: `${vc.overflow}px overflow @ ${vc.label}${vc.shot ? ` (screenshot captured)` : ''}`,
        recommendation: 'Apply max-w-full / overflow-x-clip on wide wrappers and replace fixed pixel widths with fluid grids.',
      });
    }
  }

  // 8. Non-functional buttons from UX journeys
  const deadButtons = [
    ...(uxJourneys?.desktop?.nonFunctionalButtons || []),
    ...(uxJourneys?.mobile?.nonFunctionalButtons || []),
  ];
  for (const btn of deadButtons.slice(0, 5)) {
    pushBug({
      severity: 'High',
      category: 'Non-Functional Button',
      viewport: btn.viewport || 'desktop',
      title: `Button "${btn.label}" produced no observable action`,
      description: `Clicking the button during Playwright UX journey testing triggered no DOM, URL, modal, or ARIA state change.`,
      evidence: btn.reason,
      recommendation: 'Attach working event handlers or valid anchor navigation, or disable/remove inert UI triggers.',
    });
  }

  // 9. Form validation problems
  const formIssues = [
    ...(uxJourneys?.desktop?.formValidationIssues || []),
    ...(uxJourneys?.mobile?.formValidationIssues || []),
  ];
  for (const fi of formIssues.slice(0, 5)) {
    pushBug({
      severity: 'Medium',
      category: 'Form Validation',
      viewport: fi.viewport || 'desktop',
      title: `Form usability / validation issue (${fi.viewport || 'desktop'})`,
      description: fi.issue,
      evidence: `UX Journey form scan on ${fi.viewport || 'desktop'}`,
      recommendation: 'Ensure every input has a semantic <label> and explicit required/type/error validation attributes.',
    });
  }

  // 10. Small touch targets & contrast / overlap
  if ((mobile?.navigation?.smallTouchTargets ?? 0) > 0) {
    pushBug({
      severity: mobile.navigation.smallTouchTargets >= 6 ? 'High' : 'Medium',
      category: 'Touch & Mobile Usability',
      viewport: 'mobile',
      title: `${mobile.navigation.smallTouchTargets} small touch target(s) (<40px) on Mobile`,
      description: 'Interactive buttons or links fall below comfortable mobile tap dimensions.',
      evidence: `${mobile.navigation.smallTouchTargets} interactive controls < 40px @ 390×844`,
      recommendation: 'Increase hit area to at least 44×44px with adequate spacing between adjacent controls.',
    });
  }
  if ((mobile?.layout?.overlappingComponents ?? 0) > 0 || (viewports?.tablet?.overlappingComponents ?? 0) > 0) {
    pushBug({
      severity: 'High',
      category: 'Layout Overlap',
      viewport: (mobile?.layout?.overlappingComponents ?? 0) > 0 ? 'mobile' : 'tablet',
      title: `Overlapping interactive UI components detected`,
      description: 'Adjacent interactive controls intersect in the rendered viewport.',
      evidence: `Mobile overlaps: ${mobile?.layout?.overlappingComponents ?? 0}, Tablet overlaps: ${viewports?.tablet?.overlappingComponents ?? 0}`,
      recommendation: 'Add flex-wrap, responsive gap tokens, or stack controls cleanly on narrow breakpoints.',
    });
  }
  if ((desktop?.axe?.contrastIssues ?? 0) + (mobile?.axe?.contrastIssues ?? 0) > 0) {
    pushBug({
      severity: 'Medium',
      category: 'Accessibility Contrast',
      viewport: (desktop?.axe?.contrastIssues ?? 0) > 0 ? 'desktop' : 'mobile',
      title: `Color contrast violations detected`,
      description: 'Text or control foreground/background pairs fell below WCAG AA contrast ratios.',
      evidence: `Desktop: ${desktop?.axe?.contrastIssues ?? 0}, Mobile: ${mobile?.axe?.contrastIssues ?? 0}`,
      recommendation: 'Darken body copy or lighten muted surfaces to achieve >= 4.5:1 contrast for normal text.',
    });
  }

  const bySeverity = { Critical: 0, High: 0, Medium: 0, Low: 0 };
  for (const b of bugs) {
    bySeverity[b.severity] = (bySeverity[b.severity] || 0) + 1;
  }

  return {
    total: bugs.length,
    bySeverity,
    bugs,
  };
}

