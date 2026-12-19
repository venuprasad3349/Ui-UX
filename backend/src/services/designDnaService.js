export async function extractDesignDna(page) {
  try {
    const raw = await page.evaluate(() => {
      const rgbToHex = (input) => {
        if (!input || input === 'transparent') return null;
        const match = input.match(/rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\s*\)/i);
        if (!match) return null;
        const alpha = match[4] !== undefined ? Number(match[4]) : 1;
        if (alpha === 0) return null;
        const toHex = (n) => Math.max(0, Math.min(255, Number(n))).toString(16).padStart(2, '0');
        return `#${toHex(match[1])}${toHex(match[2])}${toHex(match[3])}`.toLowerCase();
      };

      const isNeutral = (hex) => {
        if (!hex) return true;
        const r = parseInt(hex.slice(1, 3), 16);
        const g = parseInt(hex.slice(3, 5), 16);
        const b = parseInt(hex.slice(5, 7), 16);
        return Math.max(r, g, b) - Math.min(r, g, b) < 18;
      };

      const bgCounts = new Map();
      const textCounts = new Map();
      const accentCounts = new Map();
      const fontFamilyCounts = new Map();
      const fontSizeCounts = new Map();
      const fontWeightCounts = new Map();
      const lineHeightList = [];
      const radiusCounts = new Map();
      const spacingCounts = new Map();

      const addCount = (map, key) => {
        if (!key) return;
        map.set(key, (map.get(key) || 0) + 1);
      };

      const bodyStyle = getComputedStyle(document.body || document.documentElement);
      const bodyFontSize = Math.round((parseFloat(bodyStyle.fontSize) || 16) * 10) / 10;
      const bodyBgHex = rgbToHex(bodyStyle.backgroundColor) || rgbToHex(getComputedStyle(document.documentElement).backgroundColor) || '#ffffff';
      const bodyTextHex = rgbToHex(bodyStyle.color) || '#111111';
      addCount(bgCounts, bodyBgHex);
      addCount(textCounts, bodyTextHex);

      const sampleNodes = Array.from(
        document.querySelectorAll('header, nav, main, section, article, aside, footer, h1, h2, h3, h4, p, a, button, input, select, div')
      ).slice(0, 180);

      for (const el of sampleNodes) {
        const st = getComputedStyle(el);
        if (st.display === 'none' || st.visibility === 'hidden') continue;
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;

        const bg = rgbToHex(st.backgroundColor);
        const fg = rgbToHex(st.color);
        if (bg) {
          addCount(bgCounts, bg);
          if (!isNeutral(bg) && (el.tagName === 'BUTTON' || el.tagName === 'A' || rect.height <= 90)) {
            addCount(accentCounts, bg);
          }
        }
        if (fg) {
          addCount(textCounts, fg);
          if (!isNeutral(fg) && el.tagName === 'A') {
            addCount(accentCounts, fg);
          }
        }

        const primaryFont = (st.fontFamily || '').split(',')[0].replace(/['"]/g, '').trim();
        if (primaryFont) addCount(fontFamilyCounts, primaryFont);

        const fsPx = Math.round(parseFloat(st.fontSize) || 0);
        if (fsPx > 0) addCount(fontSizeCounts, `${fsPx}px`);

        if (st.fontWeight) addCount(fontWeightCounts, String(st.fontWeight));
        const lh = parseFloat(st.lineHeight);
        if (!Number.isNaN(lh) && fsPx > 0) {
          lineHeightList.push(Number((lh / fsPx).toFixed(2)));
        }

        const br = st.borderRadius;
        if (br && br !== '0px') addCount(radiusCounts, br.split(' ')[0]);

        for (const prop of ['paddingTop', 'paddingBottom', 'gap']) {
          const val = Math.round(parseFloat(st[prop]) || 0);
          if (val >= 4 && val <= 160) addCount(spacingCounts, `${val}px`);
        }
      }

      // Headings
      const h1 = document.querySelector('h1');
      const h2 = document.querySelector('h2');
      const h1SizePx = h1 ? Math.round(parseFloat(getComputedStyle(h1).fontSize) || 0) : null;
      const h2SizePx = h2 ? Math.round(parseFloat(getComputedStyle(h2).fontSize) || 0) : null;
      const h1ToBodyRatio = h1SizePx && bodyFontSize ? Number((h1SizePx / bodyFontSize).toFixed(2)) : null;

      // Buttons signature
      const buttons = Array.from(document.querySelectorAll('button, a[class*="btn" i], a[class*="button" i], [role="button"]'))
        .filter((el) => {
          const st = getComputedStyle(el);
          const r = el.getBoundingClientRect();
          return st.display !== 'none' && r.width > 20 && r.height > 16;
        })
        .slice(0, 30);

      const buttonSignatures = new Set();
      const buttonHeights = [];
      const buttonRadii = new Set();
      for (const btn of buttons) {
        const st = getComputedStyle(btn);
        const r = btn.getBoundingClientRect();
        const h = Math.round(r.height);
        const br = st.borderRadius.split(' ')[0];
        const bg = rgbToHex(st.backgroundColor) || 'transparent';
        buttonHeights.push(h);
        buttonRadii.add(br);
        buttonSignatures.add(`${br}|${st.paddingLeft}|${bg}`);
      }

      // Card styles signature
      const cards = Array.from(document.querySelectorAll('article, [class*="card" i], [class*="tile" i], [class*="panel" i]'))
        .filter((el) => {
          const st = getComputedStyle(el);
          const r = el.getBoundingClientRect();
          return st.display !== 'none' && r.width >= 140 && r.height >= 80;
        })
        .slice(0, 25);
      const cardRadii = new Set();
      const cardShadows = new Set();
      const cardPaddings = new Set();
      for (const card of cards) {
        const st = getComputedStyle(card);
        cardRadii.add(st.borderRadius.split(' ')[0]);
        cardShadows.add(st.boxShadow === 'none' ? 'none' : 'elevated');
        cardPaddings.add(`${Math.round(parseFloat(st.paddingTop) || 0)}px`);
      }

      // Navigation patterns
      const navEl = document.querySelector('header, nav');
      const navStyle = navEl ? getComputedStyle(navEl) : null;
      const navRect = navEl ? navEl.getBoundingClientRect() : null;
      const navItems = navEl ? navEl.querySelectorAll('a[href], button').length : 0;
      const isStickyOrFixed = navStyle ? navStyle.position === 'sticky' || navStyle.position === 'fixed' : false;
      const hasSearchInput = Boolean(document.querySelector('header input[type="search"], nav input[type="search"], header [role="search"]'));
      const hasMobileToggle = Boolean(document.querySelector('header button[aria-expanded], nav button[aria-label*="menu" i], header [class*="menu" i]'));

      const sortEntries = (map, limit = 8) =>
        [...map.entries()]
          .sort((a, b) => b[1] - a[1])
          .slice(0, limit)
          .map(([value, count]) => ({ value, count }));

      const spacingTokens = sortEntries(spacingCounts, 10);
      const on4pxGrid = spacingTokens.filter((t) => parseInt(t.value, 10) % 4 === 0).length;
      const gridAdherencePct = spacingTokens.length > 0 ? Math.round((on4pxGrid / spacingTokens.length) * 100) : 100;

      const avgLineHeight =
        lineHeightList.length > 0
          ? Number((lineHeightList.reduce((s, n) => s + n, 0) / lineHeightList.length).toFixed(2))
          : null;

      return {
        bodyBgHex,
        bodyTextHex,
        palette: {
          primary: sortEntries(accentCounts, 4),
          backgrounds: sortEntries(bgCounts, 5),
          text: sortEntries(textCounts, 4),
        },
        typography: {
          fontFamilies: sortEntries(fontFamilyCounts, 6),
          fontSizes: sortEntries(fontSizeCounts, 8),
          fontWeights: sortEntries(fontWeightCounts, 6),
          h1SizePx,
          h2SizePx,
          bodySizePx: bodyFontSize,
          h1ToBodyRatio,
          avgLineHeight,
        },
        spacing: {
          tokens: spacingTokens,
          gridAdherencePct,
          distinctTokensCount: spacingCounts.size,
        },
        borderRadius: {
          tokens: sortEntries(radiusCounts, 6),
          distinctCount: radiusCounts.size,
        },
        components: {
          buttons: {
            count: buttons.length,
            variantCount: buttonSignatures.size,
            radii: [...buttonRadii].slice(0, 5),
            avgHeightPx: buttonHeights.length
              ? Math.round(buttonHeights.reduce((s, h) => s + h, 0) / buttonHeights.length)
              : null,
          },
          cards: {
            count: cards.length,
            radii: [...cardRadii].slice(0, 5),
            shadows: [...cardShadows],
            paddingTokens: [...cardPaddings].slice(0, 5),
          },
          navigation: {
            present: Boolean(navEl),
            position: navStyle?.position || 'none',
            isStickyOrFixed,
            heightPx: navRect ? Math.round(navRect.height) : null,
            itemCount: navItems,
            hasSearchInput,
            hasMobileToggle,
          },
        },
      };
    });

    const inconsistencies = [];
    let penalty = 0;

    if (raw.typography.fontFamilies.length > 3) {
      inconsistencies.push(`Excessive font families detected (${raw.typography.fontFamilies.length} unique families)`);
      penalty += Math.min(18, (raw.typography.fontFamilies.length - 3) * 6);
    }
    if (raw.typography.h1ToBodyRatio !== null && raw.typography.h1ToBodyRatio < 1.35) {
      inconsistencies.push(`Weak heading hierarchy (H1/Body ratio ${raw.typography.h1ToBodyRatio}x < 1.35x)`);
      penalty += 14;
    }
    if (raw.components.buttons.radii.length > 3) {
      inconsistencies.push(`Inconsistent button border-radius tokens (${raw.components.buttons.radii.length} styles)`);
      penalty += 10;
    }
    if (raw.components.buttons.variantCount > 6) {
      inconsistencies.push(`High button style fragmentation (${raw.components.buttons.variantCount} variants)`);
      penalty += 8;
    }
    if (raw.components.cards.radii.length > 3) {
      inconsistencies.push(`Inconsistent card corner radii (${raw.components.cards.radii.length} variants)`);
      penalty += 8;
    }
    if (raw.spacing.gridAdherencePct < 75) {
      inconsistencies.push(`Irregular spacing scale (${raw.spacing.gridAdherencePct}% on 4px grid)`);
      penalty += 12;
    }
    if (raw.borderRadius.distinctCount > 6) {
      inconsistencies.push(`Unstandardized border-radius scale (${raw.borderRadius.distinctCount} values)`);
      penalty += 8;
    }

    const consistencyScore = Math.round(Math.max(25, Math.min(100, 100 - penalty)));
    const primaryHex = raw.palette.primary[0]?.value || raw.palette.text[0]?.value || '#1d1d1f';
    const secondaryHex = raw.palette.primary[1]?.value || raw.palette.backgrounds[0]?.value || raw.bodyBgHex;

    return {
      tested: true,
      primaryColor: primaryHex,
      secondaryColor: secondaryHex,
      backgroundColor: raw.bodyBgHex,
      textColor: raw.bodyTextHex,
      ...raw,
      consistencyScore,
      inconsistencies,
      summary:
        inconsistencies.length === 0
          ? `Cohesive design tokens (${raw.typography.fontFamilies[0]?.value || 'system'}, ${raw.spacing.gridAdherencePct}% 4px-grid alignment, ${raw.components.buttons.variantCount} button variants).`
          : `${inconsistencies.length} token consistency issue(s): ${inconsistencies.slice(0, 2).join('; ')}.`,
    };
  } catch (err) {
    return {
      tested: false,
      error: err.message,
      consistencyScore: null,
      inconsistencies: [],
      summary: `Design DNA extraction failed: ${err.message}`,
    };
  }
}

