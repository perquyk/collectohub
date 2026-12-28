import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cookieParser from 'cookie-parser';
import { HOST, PORT } from './config.js';
import { getDb } from './db/database.js';
import { authRouter } from './routes/auth.js';
import { adminRouter } from './routes/admin.js';
import { platformsRouter } from './routes/platforms.js';
import { itemsRouter } from './routes/items.js';
import { lookupRouter } from './routes/lookup.js';
import { backupRouter } from './routes/backup.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '15mb' }));
  app.use(cookieParser());

  app.get('/api/health', (_req, res) => {
    const db = getDb();
    db.prepare('SELECT 1').get();
    res.json({ ok: true, app: 'CollectoHub', timestamp: new Date().toISOString() });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api/platforms', platformsRouter);
  app.use('/api/items', itemsRouter);
  app.use('/api/backup', backupRouter);
  app.use('/api', lookupRouter);

  // Serve built Vite client in production
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const candidateClientDirs = [
    path.resolve(currentDir, '../../../client'), // when running from dist/server/server/src
    path.resolve(process.cwd(), 'dist/client'),
  ];
  const clientDir = candidateClientDirs.find((dir) => fs.existsSync(path.join(dir, 'index.html')));

  if (clientDir) {
    app.use(express.static(clientDir, { index: false }));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile(path.join(clientDir, 'index.html'));
    });
  }

  // Fallback JSON 404 for unknown API routes
  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API-endpoint niet gevonden.' });
  });

  return app;
}

const isMainModule =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMainModule) {
  getDb();
  const app = createApp();
  app.listen(PORT, HOST, () => {
    console.log(`CollectoHub server listening on http://${HOST}:${PORT}`);
  });
}
