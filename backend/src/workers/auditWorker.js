import { runCapturePipeline, runAnalyzePipeline } from '../services/auditPipeline.js';

const [, , mode, auditId, rawConfig] = process.argv;

if (!mode || !auditId) {
  console.error('Usage: node auditWorker.js <capture|analyze> <auditId> [configJson]');
  process.exit(1);
}

try {
  if (mode === 'capture') {
    await runCapturePipeline(auditId);
  } else if (mode === 'analyze') {
    const overrideConfig = rawConfig ? JSON.parse(rawConfig) : null;
    await runAnalyzePipeline(auditId, overrideConfig);
  } else {
    throw new Error(`Unknown worker mode: ${mode}`);
  }
  process.exit(0);
} catch (err) {
  console.error('[AuditWorker Error]', err);
  process.exit(1);
}

