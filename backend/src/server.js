import { createApp } from './app.js';
import { env } from './config/env.js';
import { auditRepository } from './db/auditRepository.js';

const app = createApp();

app.listen(env.port, () => {
  console.log(`DesignRank AI backend listening on http://localhost:${env.port}`);
  console.log(`Storage mode: ${auditRepository.storageMode()}`);
});

