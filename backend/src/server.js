import { createApp } from './app.js';
import { env } from './config/env.js';
import { auditRepository } from './db/auditRepository.js';

const app = createApp();

const server = app.listen(env.port, () => {
  console.log(`DesignRank AI backend listening on http://localhost:${env.port}`);
  console.log(`Storage mode: ${auditRepository.storageMode()}`);
});

// Prevent Node.js from dropping long-running connections
server.requestTimeout = 0;
server.keepAliveTimeout = 120000;
