import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import auditsRoutes from './routes/auditsRoutes.js';
import { errorHandler } from './middleware/errorHandler.js';
import { auditRepository } from './db/auditRepository.js';

export function createApp() {
  const app = express();

  const allowedOrigins = env.corsOrigin
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  const corsOptions = {
    origin: allowedOrigins.length <= 1 ? allowedOrigins[0] || '*' : allowedOrigins,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  };

  app.use(cors(corsOptions));
  app.options('*', cors(corsOptions));
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );
  app.use(express.json({ limit: '2mb' }));

  // Serve locally stored screenshots when Supabase Storage is not configured
  app.use('/uploads', express.static(env.uploadsDir));

  app.get('/api/health', (req, res) => {
    res.json({
      status: 'ok',
      service: 'designrank-ai-backend',
      storageMode: auditRepository.storageMode(),
    });
  });

  app.use('/api/audits', auditsRoutes);
  app.use(errorHandler);

  return app;
}

