-- DesignRank AI – Supabase PostgreSQL Schema
-- Run this in your Supabase SQL Editor to provision all tables and storage buckets.

create extension if not exists "pgcrypto";

-- 1. Audits (Comparison Runs)
create table if not exists public.audits (
  id uuid primary key default gen_random_uuid(),
  title text not null default 'Untitled UI/UX Comparison',
  status text not null default 'draft' check (
    status in ('draft', 'capturing', 'captured', 'analyzing', 'completed', 'failed')
  ),
  is_sample boolean not null default false,
  winner_site_id uuid,
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Audit Sites (Developer A, B, C, D entries)
create table if not exists public.audit_sites (
  id uuid primary key default gen_random_uuid(),
  audit_id uuid not null references public.audits(id) on delete cascade,
  slot text not null check (slot in ('A', 'B', 'C', 'D', 'E')),
  developer_label text not null,
  url text not null,
  normalized_url text not null,
  status text not null default 'pending' check (
    status in ('pending', 'capturing', 'captured', 'analyzing', 'completed', 'failed')
  ),
  error_message text,

  -- Screenshots (URLs to Supabase Storage or backend /uploads)
  screenshots jsonb not null default '{}'::jsonb,
  -- Expected shape: { desktopUrl, laptopUrl, tabletUrl, mobileUrl, smallMobileUrl, fullPageUrl, capturedAt, viewport }

  -- Objective Technical Measurements (Playwright + Lighthouse + axe-core + Keyboard + Design DNA + UX Journeys + Bug Hunter)
  objective_metrics jsonb not null default '{}'::jsonb,
  -- Expected shape: { desktop: {...}, mobile: {...}, tablet: {...}, viewports: {...}, designDna: {...}, uxJourneys: {...}, bugReport: {...}, visualHotspots: {...} }

  -- AI Vision Design Evaluation & Redesign Concepts
  ai_evaluation jsonb not null default '{}'::jsonb,
  -- Expected shape: { desktop: {...}, mobile: {...}, tablet: {...}, visualRegions: [], componentInconsistencies: [], designDnaAssessment, structuredRecommendations: [], redesignConcepts: [], strengths: [], weaknesses: [], improvements: [], provider, model }

  -- Weighted Category & Overall Scores (0-100)
  scores jsonb not null default '{}'::jsonb,
  -- Expected shape: { overall, desktop: {...}, mobile: {...}, tablet: {...}, visualDesign, userExperience, layoutConsistency, responsiveness, navigationFunctionality, accessibility, performance, stability, weights, config, rank }

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (audit_id, slot)
);

-- 3. Comparison Reports (Synthesized Winner & Recommendations)
create table if not exists public.comparison_reports (
  id uuid primary key default gen_random_uuid(),
  audit_id uuid not null unique references public.audits(id) on delete cascade,
  winner_slot text,
  winner_developer text,
  ranking jsonb not null default '[]'::jsonb,
  category_winners jsonb not null default '{}'::jsonb,
  ai_summary jsonb not null default '{}'::jsonb,
  technical_issues jsonb not null default '[]'::jsonb,
  recommendations jsonb not null default '[]'::jsonb,
  generated_at timestamptz not null default now()
);

-- Indexes
create index if not exists idx_audits_created_at on public.audits(created_at desc);
create index if not exists idx_audit_sites_audit_id on public.audit_sites(audit_id);

-- Updated_at trigger helper
create or replace function public.set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists trg_audits_updated_at on public.audits;
create trigger trg_audits_updated_at
  before update on public.audits
  for each row execute function public.set_updated_at();

drop trigger if exists trg_audit_sites_updated_at on public.audit_sites;
create trigger trg_audit_sites_updated_at
  before update on public.audit_sites
  for each row execute function public.set_updated_at();

-- Optional Storage Bucket for Screenshots (Public Read)
insert into storage.buckets (id, name, public)
values ('designrank-screenshots', 'designrank-screenshots', true)
on conflict (id) do nothing;

