import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { env } from '../config/env.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function runMigration() {
  if (!env.databaseUrl) {
    throw new Error('DATABASE_URL is not set in backend/.env');
  }

  const schemaPath = path.resolve(__dirname, '../../../supabase/schema.sql');
  const sql = await fs.readFile(schemaPath, 'utf8');

  const client = new pg.Client({
    connectionString: env.databaseUrl,
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 15000,
  });

  await client.connect();
  try {
    await client.query(sql);

    const { rows } = await client.query(`
      select table_name
      from information_schema.tables
      where table_schema = 'public'
        and table_name in ('audits', 'audit_sites', 'comparison_reports')
      order by table_name;
    `);

    const { rows: buckets } = await client.query(`
      select id, public from storage.buckets where id = 'designrank-screenshots';
    `);

    console.log('Migration succeeded!');
    console.log('Created public tables:', rows.map((r) => r.table_name).join(', '));
    console.log('Storage buckets:', JSON.stringify(buckets));
  } finally {
    await client.end();
  }
}

runMigration().catch((err) => {
  console.error('Migration failed:', err.message);
  process.exit(1);
});

