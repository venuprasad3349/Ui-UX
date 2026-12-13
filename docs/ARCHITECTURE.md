# DesignRank AI – Architecture, Modules & Roadmap

## 1. System Architecture Overview

DesignRank AI is a full-stack UI/UX benchmark and evaluation platform with a strict separation between:
- **Client SPA (`frontend/`)**: React 18+ (JavaScript ES6+), Tailwind CSS, React Router, Recharts, Axios, and `lucide-react`. Handles audit submission, live status polling, interactive desktop/mobile screenshot inspection, category breakdowns (explicitly separating objective technical telemetry from AI-evaluated design judgments), comparison grids, and PDF report export.
- **API & Analysis Engine (`backend/`)**: Node.js + Express REST API that enforces SSRF/URL security guards, persists audits and artifacts in **Supabase** (PostgreSQL + optional Storage bucket), orchestrates isolated **Playwright** browser captures, runs **Google Lighthouse** and **axe-core** audits, invokes a vision-capable AI model (**Gemini / OpenAI Vision** via backend-only keys), computes the deterministic weighted score, and generates structured comparison reports + PDF exports.

```text
[React SPA (Tailwind + Recharts + Axios)]
                  │
                  ▼  REST / JSON
[Express API Server + SSRF Security Middleware]
   ├── /api/audits                  (Create & list audits)
   ├── /api/audits/:id              (Status & full payload)
   ├── /api/audits/:id/capture      (Playwright 1440px, 390px, full-page)
   ├── /api/audits/:id/analyze      (Lighthouse + axe-core + AI Vision)
   ├── /api/audits/:id/compare      (Weighted scoring + ranking)
   └── /api/audits/:id/report       (Final report JSON & PDF stream)
                  │
        ┌─────────┴──────────┐
        ▼                    ▼
[Analysis Pipeline]    [Supabase (PostgreSQL + Storage)]
 - URL/SSRF Guard       - audits
 - Playwright           - audit_sites
 - Lighthouse           - site_screenshots
 - axe-core             - site_metrics
 - AI Vision API        - comparison_reports
 - Scoring Engine
```

## 2. Folder Structure

```text
ui&ux/
├── docs/
│   └── ARCHITECTURE.md
├── supabase/
│   └── schema.sql
├── frontend/
│   ├── index.html
│   ├── package.json
│   ├── tailwind.config.js
│   ├── postcss.config.js
│   ├── vite.config.js
│   └── src/
│       ├── main.jsx
│       ├── App.jsx
│       ├── index.css
│       ├── api/
│       │   ├── client.js           # Axios instance & interceptors
│       │   └── auditsApi.js        # Typed REST API wrappers
│       ├── hooks/
│       │   ├── useTheme.js         # Light (default) / Dark theme toggle
│       │   ├── useAudits.js        # Audit list & dashboard KPIs
│       │   └── useAuditDetail.js   # Audit detail, polling, & actions
│       ├── data/
│       │   └── sampleAudits.js     # Clearly-labeled demo/mock dataset
│       ├── utils/
│       │   ├── urlValidation.js    # Client-side URL validation & SSRF pre-check
│       │   ├── scoring.js          # Weighted formula & score badge helpers
│       │   └── pdfExport.js        # Client print/PDF fallback helper
│       ├── components/
│       │   ├── layout/
│       │   │   ├── AppShell.jsx    # Sidebar/topbar Linear-inspired SaaS shell
│       │   │   └── PageHeader.jsx
│       │   ├── common/
│       │   │   ├── StatusBadge.jsx
│       │   │   ├── ScoreBadge.jsx
│       │   │   ├── ProgressBar.jsx
│       │   │   └── DemoBanner.jsx  # Explicit indicator when viewing sample data
│       │   ├── charts/
│       │   │   ├── CategoryBarChart.jsx
│       │   │   └── DimensionRadarChart.jsx
│       │   ├── screenshots/
│       │   │   └── ScreenshotViewportModal.jsx
│       │   └── comparison/
│       │       └── SiteComparisonCard.jsx
│       └── pages/
│           ├── DashboardPage.jsx       # Page 1: KPIs & history
│           ├── NewAuditPage.jsx        # Page 2: 2–4 URL input cards (A–D)
│           ├── ScreenshotsPage.jsx     # Page 3: 1440px, 390px, full-page viewer
│           ├── AnalysisPage.jsx        # Page 4: Objective vs AI breakdown
│           ├── ComparisonPage.jsx      # Comparison grid + charts + ranking
│           └── ReportPage.jsx          # Final evaluation report + PDF download
└── backend/
    ├── package.json
    ├── .env.example
    └── src/
        ├── server.js
        ├── app.js
        ├── config/
        │   └── env.js
        ├── db/
        │   ├── supabaseClient.js       # Supabase service-role client
        │   └── auditRepository.js      # Supabase CRUD + local fallback store
        ├── security/
        │   └── urlGuard.js             # SSRF, private IP, protocol & redirect guard
        ├── services/
        │   ├── playwrightService.js    # 1440px, 390px, full-page + stability checks
        │   ├── lighthouseService.js    # Performance & Core Web Vitals (LCP/CLS/INP/TBT)
        │   ├── axeService.js           # axe-core accessibility violations
        │   ├── visionAiService.js      # Vision AI evaluation (Gemini / OpenAI)
        │   ├── scoringService.js       # 25/20/15/15/15/10 weighted calculator
        │   ├── reportService.js        # Structured winner & recommendations
        │   └── pdfService.js           # PDFKit report generator
        ├── controllers/
        │   └── auditsController.js
        ├── routes/
        │   └── auditsRoutes.js
        └── middleware/
            └── errorHandler.js
```

## 3. Module Responsibilities

- **`security/urlGuard.js`**: Enforces `http:`/`https:` only, resolves DNS hostnames, blocks loopback (`127.0.0.0/8`, `::1`), RFC1918 private networks (`10/8`, `172.16/12`, `192.168/16`), link-local (`169.254/16`), metadata endpoints, and validates redirect chains before Playwright navigation.
- **`services/playwrightService.js`**: Launches an isolated Chromium browser context per site with strict timeouts, disables unsafe resources, captures standardized desktop (`1440x900`), mobile (`390x844`), and full-page (`1440px` fullPage) screenshots, and collects DOM stability metrics (console/page errors, failed requests, broken images, horizontal overflow, broken link sampling).
- **`services/lighthouseService.js`**: Runs Google Lighthouse against the target URL in headless Chromium to measure Performance score, LCP, CLS, INP/FID proxy, and TBT.
- **`services/axeService.js`**: Injects `@axe-core/playwright` into the loaded Playwright page across desktop and mobile viewports to measure color contrast, missing labels, alt attributes, keyboard navigation issues, and WCAG violations.
- **`services/visionAiService.js`**: Sends captured screenshots plus sanitized objective audit summaries to a backend-configured Vision AI provider (OpenAI GPT-4o / Google Gemini) using strict structured JSON output. Never invents scores without real screenshots/audit inputs; clearly reports when AI analysis is unavailable if no key is configured.
- **`services/scoringService.js`**: Implements the exact scoring formula:
  `Overall = (Visual Design * 0.25) + (UX * 0.20) + (Responsiveness * 0.15) + (Performance * 0.15) + (Accessibility * 0.15) + (Technical Stability * 0.10)`
- **`db/auditRepository.js`**: Persists all audits, sites, screenshots, objective metrics, AI judgments, and comparison reports in **Supabase** PostgreSQL (`audits`, `audit_sites`, `comparison_reports`) and optionally uploads screenshots to Supabase Storage (with local `/uploads` serving fallback).

## 4. Development Roadmap

1. **Phase 1 — Frontend Foundation & Sample Mode**: React SPA, routing, theme system, Dashboard, URL input (A–D), Screenshots gallery, Analysis breakdown, Comparison grid + Recharts, and Report page with clearly marked sample data.
2. **Phase 2 — Express Backend & Supabase Persistence**: REST endpoints (`/api/audits` CRUD + pipeline triggers), SSRF guard, and Supabase schema + repository.
3. **Phase 3 — Playwright Capture**: Standardized 1440px, 390px, and full-page capture + technical stability telemetry.
4. **Phase 4 — Lighthouse & axe-core**: Objective Core Web Vitals and WCAG accessibility auditing.
5. **Phase 5 — Vision AI Evaluation**: Backend Vision AI integration evaluating visual design, UX, responsiveness, hierarchy, and layout clarity.
6. **Phase 6 — Weighted Scoring & Comparison**: Deterministic weighted scoring and ranking engine.
7. **Phase 7 — Final Reports & PDF Download**: Narrative synthesis + downloadable PDF report via `/api/audits/:id/report?format=pdf`.

