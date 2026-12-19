import fs from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';
import { v4 as uuidv4 } from 'uuid';
import { env } from '../config/env.js';
import { getSupabaseClient, isSupabaseConfigured } from './supabaseClient.js';

let pgPool = null;
function isPgConfigured() {
  return !isSupabaseConfigured() && Boolean(env.databaseUrl);
}
function getPgPool() {
  if (!pgPool) {
    pgPool = new pg.Pool({
      connectionString: env.databaseUrl,
      ssl: { rejectUnauthorized: false },
    });
  }
  return pgPool;
}

async function readLocalStore() {
  try {
    const raw = await fs.readFile(env.localDbFile, 'utf8');
    return JSON.parse(raw);
  } catch {
    return { audits: [] };
  }
}

async function writeLocalStore(data) {
  await fs.mkdir(path.dirname(env.localDbFile), { recursive: true });
  await fs.writeFile(env.localDbFile, JSON.stringify(data, null, 2), 'utf8');
}

function mapSupabaseAudit(row, sites = [], reportRow = null) {
  return {
    id: row.id,
    title: row.title,
    status: row.status,
    isSample: Boolean(row.is_sample),
    winnerSiteId: row.winner_site_id || null,
    errorMessage: row.error_message || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    sites: sites
      .slice()
      .sort((a, b) => a.slot.localeCompare(b.slot))
      .map((s) => ({
        id: s.id,
        auditId: s.audit_id,
        slot: s.slot,
        developerLabel: s.developer_label,
        url: s.url,
        normalizedUrl: s.normalized_url,
        status: s.status,
        errorMessage: s.error_message || null,
        screenshots: s.screenshots || {},
        objectiveMetrics: s.objective_metrics || {},
        aiEvaluation: s.ai_evaluation || {},
        scores: s.scores || {},
      })),
    report: reportRow
      ? {
          winnerSlot: reportRow.winner_slot,
          winnerDeveloper: reportRow.winner_developer,
          ranking: reportRow.ranking || [],
          categoryWinners: reportRow.category_winners || {},
          aiSummary: reportRow.ai_summary || {},
          technicalIssues: reportRow.technical_issues || [],
          recommendations: reportRow.recommendations || [],
          winnerReasons: reportRow.ai_summary?.winnerReasons || [],
          finalRecommendation: reportRow.ai_summary?.finalRecommendation || '',
          screenshotComparison: reportRow.ai_summary?.screenshotComparison || null,
          uxJourneySummary: reportRow.ai_summary?.uxJourneySummary || [],
          designDnaSummary: reportRow.ai_summary?.designDnaSummary || [],
          bugCountsBySeverity: reportRow.ai_summary?.bugCountsBySeverity || null,
          outcome: reportRow.ai_summary?.outcome || null,
          generatedAt: reportRow.generated_at,
        }
      : null,
  };
}

export const auditRepository = {
  storageMode() {
    if (isSupabaseConfigured()) return 'supabase';
    if (isPgConfigured()) return 'supabase-postgres';
    return 'local-json-fallback';
  },

  async listAudits() {
    if (isSupabaseConfigured()) {
      const supabase = getSupabaseClient();
      const { data: audits, error } = await supabase
        .from('audits')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(50);
      if (error) throw new Error(`Supabase listAudits failed: ${error.message}`);

      if (!audits || audits.length === 0) return [];
      const ids = audits.map((a) => a.id);

      const [{ data: sites }, { data: reports }] = await Promise.all([
        supabase.from('audit_sites').select('*').in('audit_id', ids),
        supabase.from('comparison_reports').select('*').in('audit_id', ids),
      ]);

      return audits.map((a) =>
        mapSupabaseAudit(
          a,
          (sites || []).filter((s) => s.audit_id === a.id),
          (reports || []).find((r) => r.audit_id === a.id) || null
        )
      );
    }

    if (isPgConfigured()) {
      const pool = getPgPool();
      const { rows: audits } = await pool.query('select * from public.audits order by created_at desc limit 50');
      if (audits.length === 0) return [];
      const ids = audits.map((a) => a.id);
      const [{ rows: sites }, { rows: reports }] = await Promise.all([
        pool.query('select * from public.audit_sites where audit_id = any($1::uuid[])', [ids]),
        pool.query('select * from public.comparison_reports where audit_id = any($1::uuid[])', [ids]),
      ]);
      return audits.map((a) =>
        mapSupabaseAudit(
          a,
          sites.filter((s) => s.audit_id === a.id),
          reports.find((r) => r.audit_id === a.id) || null
        )
      );
    }

    const store = await readLocalStore();
    return store.audits.slice().sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  },

  async getAuditById(id) {
    const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if ((isSupabaseConfigured() || isPgConfigured()) && !uuidRe.test(String(id || ''))) {
      return null;
    }

    if (isSupabaseConfigured()) {
      const supabase = getSupabaseClient();
      const { data: audit, error } = await supabase.from('audits').select('*').eq('id', id).maybeSingle();
      if (error) throw new Error(`Supabase getAuditById failed: ${error.message}`);
      if (!audit) return null;

      const [{ data: sites }, { data: report }] = await Promise.all([
        supabase.from('audit_sites').select('*').eq('audit_id', id),
        supabase.from('comparison_reports').select('*').eq('audit_id', id).maybeSingle(),
      ]);

      return mapSupabaseAudit(audit, sites || [], report || null);
    }

    if (isPgConfigured()) {
      const pool = getPgPool();
      const { rows: audits } = await pool.query('select * from public.audits where id = $1', [id]);
      if (audits.length === 0) return null;
      const [{ rows: sites }, { rows: reports }] = await Promise.all([
        pool.query('select * from public.audit_sites where audit_id = $1', [id]),
        pool.query('select * from public.comparison_reports where audit_id = $1', [id]),
      ]);
      return mapSupabaseAudit(audits[0], sites, reports[0] || null);
    }

    const store = await readLocalStore();
    return store.audits.find((a) => a.id === id) || null;
  },

  async createAudit({ title, sites }) {
    const now = new Date().toISOString();
    const auditId = uuidv4();

    if (isSupabaseConfigured()) {
      const supabase = getSupabaseClient();
      const { data: auditRow, error: auditErr } = await supabase
        .from('audits')
        .insert({ id: auditId, title, status: 'draft', is_sample: false })
        .select()
        .single();
      if (auditErr) throw new Error(`Supabase createAudit failed: ${auditErr.message}`);

      const siteInserts = sites.map((s) => ({
        id: uuidv4(),
        audit_id: auditId,
        slot: s.slot,
        developer_label: s.developerLabel,
        url: s.url,
        normalized_url: s.normalizedUrl || s.url,
        status: 'pending',
      }));

      const { data: siteRows, error: siteErr } = await supabase
        .from('audit_sites')
        .insert(siteInserts)
        .select();
      if (siteErr) throw new Error(`Supabase insert sites failed: ${siteErr.message}`);

      return mapSupabaseAudit(auditRow, siteRows || [], null);
    }

    if (isPgConfigured()) {
      const pool = getPgPool();
      const { rows: [auditRow] } = await pool.query(
        'insert into public.audits (id, title, status, is_sample) values ($1, $2, $3, false) returning *',
        [auditId, title, 'draft']
      );
      const siteRows = [];
      for (const s of sites) {
        const { rows: [sr] } = await pool.query(
          `insert into public.audit_sites (id, audit_id, slot, developer_label, url, normalized_url, status)
           values ($1, $2, $3, $4, $5, $6, 'pending') returning *`,
          [uuidv4(), auditId, s.slot, s.developerLabel, s.url, s.normalizedUrl || s.url]
        );
        siteRows.push(sr);
      }
      return mapSupabaseAudit(auditRow, siteRows, null);
    }

    const newAudit = {
      id: auditId,
      title,
      status: 'draft',
      isSample: false,
      winnerSiteId: null,
      errorMessage: null,
      createdAt: now,
      updatedAt: now,
      sites: sites.map((s) => ({
        id: uuidv4(),
        auditId,
        slot: s.slot,
        developerLabel: s.developerLabel,
        url: s.url,
        normalizedUrl: s.normalizedUrl || s.url,
        status: 'pending',
        errorMessage: null,
        screenshots: {},
        objectiveMetrics: {},
        aiEvaluation: {},
        scores: {},
      })),
      report: null,
    };

    const store = await readLocalStore();
    store.audits.unshift(newAudit);
    await writeLocalStore(store);
    return newAudit;
  },

  async updateAuditStatus(id, status, extra = {}) {
    if (isSupabaseConfigured()) {
      const supabase = getSupabaseClient();
      const patch = { status };
      if (extra.winnerSiteId !== undefined) patch.winner_site_id = extra.winnerSiteId;
      if (extra.errorMessage !== undefined) patch.error_message = extra.errorMessage;
      const { error } = await supabase.from('audits').update(patch).eq('id', id);
      if (error) throw new Error(`Supabase updateAuditStatus failed: ${error.message}`);
      return this.getAuditById(id);
    }

    if (isPgConfigured()) {
      const pool = getPgPool();
      await pool.query(
        `update public.audits
         set status = $2,
             winner_site_id = coalesce($3, winner_site_id),
             error_message = coalesce($4, error_message)
         where id = $1`,
        [id, status, extra.winnerSiteId ?? null, extra.errorMessage ?? null]
      );
      return this.getAuditById(id);
    }

    const store = await readLocalStore();
    const audit = store.audits.find((a) => a.id === id);
    if (!audit) return null;
    audit.status = status;
    audit.updatedAt = new Date().toISOString();
    if (extra.winnerSiteId !== undefined) audit.winnerSiteId = extra.winnerSiteId;
    if (extra.errorMessage !== undefined) audit.errorMessage = extra.errorMessage;
    await writeLocalStore(store);
    return audit;
  },

  async updateSite(auditId, siteId, patch) {
    if (isSupabaseConfigured()) {
      const supabase = getSupabaseClient();
      const dbPatch = {};
      if (patch.status !== undefined) dbPatch.status = patch.status;
      if (patch.errorMessage !== undefined) dbPatch.error_message = patch.errorMessage;
      if (patch.screenshots !== undefined) dbPatch.screenshots = patch.screenshots;
      if (patch.objectiveMetrics !== undefined) dbPatch.objective_metrics = patch.objectiveMetrics;
      if (patch.aiEvaluation !== undefined) dbPatch.ai_evaluation = patch.aiEvaluation;
      if (patch.scores !== undefined) dbPatch.scores = patch.scores;

      const { error } = await supabase
        .from('audit_sites')
        .update(dbPatch)
        .eq('id', siteId)
        .eq('audit_id', auditId);
      if (error) throw new Error(`Supabase updateSite failed: ${error.message}`);
      return;
    }

    if (isPgConfigured()) {
      const pool = getPgPool();
      await pool.query(
        `update public.audit_sites
         set status = coalesce($3, status),
             error_message = coalesce($4, error_message),
             screenshots = coalesce($5::jsonb, screenshots),
             objective_metrics = coalesce($6::jsonb, objective_metrics),
             ai_evaluation = coalesce($7::jsonb, ai_evaluation),
             scores = coalesce($8::jsonb, scores)
         where id = $1 and audit_id = $2`,
        [
          siteId,
          auditId,
          patch.status ?? null,
          patch.errorMessage ?? null,
          patch.screenshots ? JSON.stringify(patch.screenshots) : null,
          patch.objectiveMetrics ? JSON.stringify(patch.objectiveMetrics) : null,
          patch.aiEvaluation ? JSON.stringify(patch.aiEvaluation) : null,
          patch.scores ? JSON.stringify(patch.scores) : null,
        ]
      );
      return;
    }

    const store = await readLocalStore();
    const audit = store.audits.find((a) => a.id === auditId);
    if (!audit) return;
    const site = audit.sites.find((s) => s.id === siteId);
    if (!site) return;
    Object.assign(site, patch);
    audit.updatedAt = new Date().toISOString();
    await writeLocalStore(store);
  },

  async saveComparisonReport(auditId, report) {
    if (isSupabaseConfigured()) {
      const supabase = getSupabaseClient();
      const payload = {
        audit_id: auditId,
        winner_slot: report.winnerSlot,
        winner_developer: report.winnerDeveloper,
        ranking: report.ranking,
        category_winners: report.categoryWinners,
        ai_summary: {
          ...report.aiSummary,
          winnerReasons: report.winnerReasons,
          finalRecommendation: report.finalRecommendation,
          screenshotComparison: report.screenshotComparison || null,
          uxJourneySummary: report.uxJourneySummary || [],
          designDnaSummary: report.designDnaSummary || [],
          bugCountsBySeverity: report.bugCountsBySeverity || null,
          outcome: report.outcome || 'completed',
        },
        technical_issues: report.technicalIssues || [],
        recommendations: report.recommendations || [],
        generated_at: report.generatedAt,
      };
      const { error } = await supabase
        .from('comparison_reports')
        .upsert(payload, { onConflict: 'audit_id' });
      if (error) throw new Error(`Supabase saveComparisonReport failed: ${error.message}`);
      return this.getAuditById(auditId);
    }

    if (isPgConfigured()) {
      const pool = getPgPool();
      const aiSummary = {
        ...report.aiSummary,
        winnerReasons: report.winnerReasons,
        finalRecommendation: report.finalRecommendation,
        screenshotComparison: report.screenshotComparison || null,
        uxJourneySummary: report.uxJourneySummary || [],
        designDnaSummary: report.designDnaSummary || [],
        bugCountsBySeverity: report.bugCountsBySeverity || null,
        outcome: report.outcome || 'completed',
      };
      await pool.query(
        `insert into public.comparison_reports
          (audit_id, winner_slot, winner_developer, ranking, category_winners, ai_summary, technical_issues, recommendations, generated_at)
         values ($1, $2, $3, $4::jsonb, $5::jsonb, $6::jsonb, $7::jsonb, $8::jsonb, $9)
         on conflict (audit_id) do update set
          winner_slot = excluded.winner_slot,
          winner_developer = excluded.winner_developer,
          ranking = excluded.ranking,
          category_winners = excluded.category_winners,
          ai_summary = excluded.ai_summary,
          technical_issues = excluded.technical_issues,
          recommendations = excluded.recommendations,
          generated_at = excluded.generated_at`,
        [
          auditId,
          report.winnerSlot,
          report.winnerDeveloper,
          JSON.stringify(report.ranking || []),
          JSON.stringify(report.categoryWinners || {}),
          JSON.stringify(aiSummary),
          JSON.stringify(report.technicalIssues || []),
          JSON.stringify(report.recommendations || []),
          report.generatedAt,
        ]
      );
      return this.getAuditById(auditId);
    }

    const store = await readLocalStore();
    const audit = store.audits.find((a) => a.id === auditId);
    if (!audit) return null;
    audit.report = report;
    audit.updatedAt = new Date().toISOString();
    await writeLocalStore(store);
    return audit;
  },

  async uploadScreenshot(auditId, slot, filename, buffer) {
    if (isSupabaseConfigured()) {
      const supabase = getSupabaseClient();
      const storagePath = `${auditId}/${slot}/${filename}`;
      const { error } = await supabase.storage
        .from(env.supabaseStorageBucket)
        .upload(storagePath, buffer, {
          contentType: 'image/png',
          upsert: true,
        });
      if (!error) {
        const { data } = supabase.storage
          .from(env.supabaseStorageBucket)
          .getPublicUrl(storagePath);
        if (data?.publicUrl) return data.publicUrl;
      }
    }

    const dir = path.join(env.uploadsDir, auditId, slot);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, filename), buffer);
    return `/uploads/${auditId}/${slot}/${filename}`;
  },

  async deleteAudit(id) {
    if (isSupabaseConfigured()) {
      const supabase = getSupabaseClient();
      // Best-effort cleanup of stored screenshots for this audit
      try {
        const { data: folders } = await supabase.storage
          .from(env.supabaseStorageBucket)
          .list(id);
        if (Array.isArray(folders) && folders.length > 0) {
          const filesToRemove = [];
          for (const item of folders) {
            const { data: nested } = await supabase.storage
              .from(env.supabaseStorageBucket)
              .list(`${id}/${item.name}`);
            if (Array.isArray(nested)) {
              for (const f of nested) {
                filesToRemove.push(`${id}/${item.name}/${f.name}`);
              }
            }
          }
          if (filesToRemove.length > 0) {
            await supabase.storage.from(env.supabaseStorageBucket).remove(filesToRemove);
          }
        }
      } catch {
        // ignore storage cleanup errors
      }

      const { error } = await supabase.from('audits').delete().eq('id', id);
      if (error) throw new Error(`Supabase deleteAudit failed: ${error.message}`);
      return true;
    }

    if (isPgConfigured()) {
      const pool = getPgPool();
      const res = await pool.query('delete from public.audits where id = $1', [id]);
      return res.rowCount > 0;
    }

    const store = await readLocalStore();
    const before = store.audits.length;
    store.audits = store.audits.filter((a) => a.id !== id);
    if (store.audits.length === before) return false;
    await writeLocalStore(store);
    await fs.rm(path.join(env.uploadsDir, id), { recursive: true, force: true }).catch(() => {});
    return true;
  },

  async createCombinedAudit({ title, sites }) {
    const now = new Date().toISOString();
    const auditId = uuidv4();

    if (isSupabaseConfigured()) {
      const supabase = getSupabaseClient();
      const { data: auditRow, error: auditErr } = await supabase
        .from('audits')
        .insert({ id: auditId, title, status: 'completed', is_sample: false })
        .select()
        .single();
      if (auditErr) throw new Error(`Supabase createCombinedAudit failed: ${auditErr.message}`);

      const siteInserts = sites.map((s) => ({
        id: uuidv4(),
        audit_id: auditId,
        slot: s.slot,
        developer_label: s.developerLabel,
        url: s.url,
        normalized_url: s.normalizedUrl || s.url,
        status: 'completed',
        screenshots: s.screenshots || {},
        objective_metrics: s.objectiveMetrics || {},
        ai_evaluation: s.aiEvaluation || {},
        scores: s.scores || {},
      }));

      const { data: siteRows, error: siteErr } = await supabase
        .from('audit_sites')
        .insert(siteInserts)
        .select();
      if (siteErr) throw new Error(`Supabase insert combined sites failed: ${siteErr.message}`);

      return mapSupabaseAudit(auditRow, siteRows || [], null);
    }

    if (isPgConfigured()) {
      const pool = getPgPool();
      const { rows: [auditRow] } = await pool.query(
        'insert into public.audits (id, title, status, is_sample) values ($1, $2, $3, false) returning *',
        [auditId, title, 'completed']
      );
      const siteRows = [];
      for (const s of sites) {
        const { rows: [sr] } = await pool.query(
          `insert into public.audit_sites
            (id, audit_id, slot, developer_label, url, normalized_url, status, screenshots, objective_metrics, ai_evaluation, scores)
           values ($1, $2, $3, $4, $5, $6, 'completed', $7::jsonb, $8::jsonb, $9::jsonb, $10::jsonb) returning *`,
          [
            uuidv4(),
            auditId,
            s.slot,
            s.developerLabel,
            s.url,
            s.normalizedUrl || s.url,
            JSON.stringify(s.screenshots || {}),
            JSON.stringify(s.objectiveMetrics || {}),
            JSON.stringify(s.aiEvaluation || {}),
            JSON.stringify(s.scores || {}),
          ]
        );
        siteRows.push(sr);
      }
      return mapSupabaseAudit(auditRow, siteRows, null);
    }

    const newAudit = {
      id: auditId,
      title,
      status: 'completed',
      isSample: false,
      winnerSiteId: null,
      errorMessage: null,
      createdAt: now,
      updatedAt: now,
      sites: sites.map((s) => ({
        id: uuidv4(),
        auditId,
        slot: s.slot,
        developerLabel: s.developerLabel,
        url: s.url,
        normalizedUrl: s.normalizedUrl || s.url,
        status: 'completed',
        errorMessage: null,
        screenshots: s.screenshots || {},
        objectiveMetrics: s.objectiveMetrics || {},
        aiEvaluation: s.aiEvaluation || {},
        scores: s.scores || {},
      })),
      report: null,
    };

    const store = await readLocalStore();
    store.audits.unshift(newAudit);
    await writeLocalStore(store);
    return newAudit;
  },

  async findRecentCompletedSite(normalizedUrl, excludeAuditId = null, maxAgeMs = 6 * 60 * 60 * 1000) {
    if (!normalizedUrl) return null;
    const audits = await this.listAudits();
    const cutoff = Date.now() - maxAgeMs;

    for (const audit of audits) {
      if (!audit || audit.id === excludeAuditId || audit.status !== 'completed') continue;
      const updatedMs = Date.parse(audit.updatedAt || audit.createdAt || '');
      if (!Number.isNaN(updatedMs) && updatedMs < cutoff) continue;

      const match = (audit.sites || []).find((s) => {
        const siteUrl = s?.normalizedUrl || s?.url;
        return (
          siteUrl === normalizedUrl &&
          s.status === 'completed' &&
          s.screenshots?.desktopUrl &&
          s.screenshots?.mobileUrl &&
          s.objectiveMetrics?.desktop?.tested &&
          s.objectiveMetrics?.mobile?.tested &&
          s.objectiveMetrics?.desktop?.lighthouse?.tested &&
          s.objectiveMetrics?.mobile?.lighthouse?.tested &&
          s.objectiveMetrics?.desktop?.axe?.tested &&
          s.objectiveMetrics?.mobile?.axe?.tested &&
          s.objectiveMetrics?.designDna?.tested &&
          s.objectiveMetrics?.uxJourneys?.desktop &&
          s.aiEvaluation?.visualRegions
        );
      });

      if (match) {
        return {
          auditId: audit.id,
          screenshots: match.screenshots,
          objectiveMetrics: match.objectiveMetrics,
          aiEvaluation: match.aiEvaluation,
        };
      }
    }
    return null;
  },
};
