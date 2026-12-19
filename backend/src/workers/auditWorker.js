import { runCapturePipeline, runAnalyzePipeline } from '../services/auditPipeline.js';

const [, , mode, auditId, rawConfig, ...extraFlags] = process.argv;

if (!mode || !auditId) {
  console.error('Usage: node auditWorker.js <capture|analyze> <auditId> [configJson]');
  process.exit(1);
}

const WORKER_TIMEOUT_MS = Number(process.env.WORKER_TIMEOUT_MS || 120000);
setTimeout(() => {
  console.error(`[AuditWorker Timeout] Exceeded ${WORKER_TIMEOUT_MS}ms for ${mode}:${auditId}`);
  process.exit(1);
}, WORKER_TIMEOUT_MS).unref();

try {
  if (mode === 'capture') {
    await runCapturePipeline(auditId);
  } else if (mode === 'analyze') {
    const overrideConfig = rawConfig && rawConfig !== 'null' ? JSON.parse(rawConfig) : null;
    const forceRefresh = extraFlags.includes('--force-refresh');
    const onlyIncomplete = extraFlags.includes('--only-incomplete');
    await runAnalyzePipeline(auditId, overrideConfig, { forceRefresh, onlyIncomplete });
  } else {
    throw new Error(`Unknown worker mode: ${mode}`);
  }
  process.exit(0);
} catch (err) {
  console.error('[AuditWorker Error]', err);
  process.exit(1);
}

