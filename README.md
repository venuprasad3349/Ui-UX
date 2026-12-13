# DesignRank AI — UI/UX Benchmark & Evaluation Platform

An AI-powered benchmark platform built with **React.js + Tailwind CSS + Recharts** and **Node.js + Express + Supabase + Playwright + Lighthouse + axe-core + Vision AI**.

## Project Structure

- `docs/ARCHITECTURE.md` — Architecture diagram, module responsibilities, and 7-phase roadmap
- `supabase/schema.sql` — Supabase PostgreSQL tables (`audits`, `audit_sites`, `comparison_reports`) & Storage bucket
- `frontend/` — React.js (ES6+) SPA with 6 pages (Dashboard, URL Input A–D, Screenshots, UI/UX Analysis, Comparison Dashboard, Final Report + PDF download)
- `backend/` — Express REST API with SSRF guard, Playwright capture, Lighthouse CWV, axe-core accessibility, Vision AI critique, weighted scoring, and PDF generation

## Setup

### 1. Supabase Database Setup
1. Create a Supabase project.
2. Open the Supabase **SQL Editor** and run [`supabase/schema.sql`](./supabase/schema.sql).
3. Copy your project URL and **service_role** key into `backend/.env` (see `backend/.env.example`).

*(If `SUPABASE_URL` is left blank, the backend automatically uses a local JSON fallback in `backend/data/audits-store.json` and serves screenshots from `/uploads` so you can test locally first.)*

### 2. Backend Setup
```powershell
cd backend
cp .env.example .env
npm install
npx playwright install chromium
npm run dev
```

### 3. Frontend Setup
```powershell
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173`.

