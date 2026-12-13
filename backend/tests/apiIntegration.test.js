import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';

function startTestServer() {
  const app = createApp();
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

test('Express REST API health, validation, SSRF rejection, and audit CRUD', async () => {
  const prevSupabaseUrl = env.supabaseUrl;
  const prevDatabaseUrl = env.databaseUrl;
  env.supabaseUrl = '';
  env.databaseUrl = '';

  let previousStore = null;
  try {
    previousStore = await fs.readFile(env.localDbFile, 'utf8');
  } catch {
    previousStore = null;
  }

  const { server, baseUrl } = await startTestServer();

  try {
    // 1. Health check
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const healthJson = await healthRes.json();
    assert.equal(healthJson.status, 'ok');

    // 2. Reject empty sites array (0 sites)
    const badCountRes = await fetch(`${baseUrl}/api/audits`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Invalid Count',
        sites: [],
      }),
    });
    assert.equal(badCountRes.status, 400);

    // 2b. Allow single-website standalone audit (1 site) and 5-website audit (A-E)
    const singleRes = await fetch(`${baseUrl}/api/audits`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Single Website Audit',
        sites: [{ slot: 'A', developerLabel: 'Solo Dev', url: 'https://example.com' }],
      }),
    });
    assert.equal(singleRes.status, 201);
    const singleJson = await singleRes.json();
    assert.equal(singleJson.audit.sites.length, 1);

    const fiveRes = await fetch(`${baseUrl}/api/audits`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: '5 Website Audit',
        sites: [
          { slot: 'A', developerLabel: 'Dev A', url: 'https://example.com' },
          { slot: 'B', developerLabel: 'Dev B', url: 'https://example.org' },
          { slot: 'C', developerLabel: 'Dev C', url: 'https://example.net' },
          { slot: 'D', developerLabel: 'Dev D', url: 'https://iana.org' },
          { slot: 'E', developerLabel: 'Dev E', url: 'https://w3.org' },
        ],
      }),
    });
    assert.equal(fiveRes.status, 201);
    const fiveJson = await fiveRes.json();
    assert.equal(fiveJson.audit.sites.length, 5);

    // 3. Reject SSRF private/localhost target
    const ssrfRes = await fetch(`${baseUrl}/api/audits`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'SSRF Test',
        sites: [
          { slot: 'A', developerLabel: 'Dev A', url: 'http://127.0.0.1:8080' },
          { slot: 'B', developerLabel: 'Dev B', url: 'https://example.com' },
        ],
      }),
    });
    assert.equal(ssrfRes.status, 400);
    const ssrfJson = await ssrfRes.json();
    assert.match(ssrfJson.error, /Blocked/i);

    // 4. Create valid audit (using public domain example.com & example.org)
    const createRes = await fetch(`${baseUrl}/api/audits`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'API Integration Test Audit',
        sites: [
          { slot: 'A', developerLabel: 'Dev A', url: 'https://example.com' },
          { slot: 'B', developerLabel: 'Dev B', url: 'https://example.org' },
        ],
      }),
    });
    assert.equal(createRes.status, 201);
    const { audit } = await createRes.json();
    assert.ok(audit.id);
    assert.equal(audit.sites.length, 2);

    // 5. Retrieve audit, comparison, JSON report, and PDF stream
    const getRes = await fetch(`${baseUrl}/api/audits/${audit.id}`);
    assert.equal(getRes.status, 200);

    const compareRes = await fetch(`${baseUrl}/api/audits/${audit.id}/compare`);
    assert.equal(compareRes.status, 200);

    const reportRes = await fetch(`${baseUrl}/api/audits/${audit.id}/report`);
    assert.equal(reportRes.status, 200);

    const pdfRes = await fetch(`${baseUrl}/api/audits/${audit.id}/report?format=pdf`);
    assert.equal(pdfRes.status, 200);
    assert.match(pdfRes.headers.get('content-type') || '', /application\/pdf/);
    const pdfBuffer = Buffer.from(await pdfRes.arrayBuffer());
    assert.ok(pdfBuffer.subarray(0, 4).toString('utf8') === '%PDF');

    // 6. Delete audit
    const delRes = await fetch(`${baseUrl}/api/audits/${singleJson.audit.id}`, {
      method: 'DELETE',
    });
    assert.equal(delRes.status, 200);
    const delCheck = await fetch(`${baseUrl}/api/audits/${singleJson.audit.id}`);
    assert.equal(delCheck.status, 404);
  } finally {
    env.supabaseUrl = prevSupabaseUrl;
    env.databaseUrl = prevDatabaseUrl;
    server.close();
    if (previousStore !== null) {
      await fs.writeFile(env.localDbFile, previousStore, 'utf8');
    } else {
      await fs.rm(env.localDbFile, { force: true });
    }
  }
});
